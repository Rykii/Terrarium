# `@terrarium/game-protocol`

Protocol v1 is the only wire-contract source shared by the Terrarium server and web client. The
package has no dependency on simulation, content, server, or web code.

## Public API

- `http.ts` exports strict Zod schemas for create/join responses, the locked Colyseus 0.17 seat
  reservation, the three-part live connection contract, API failures, and ephemeral live reconnect
  tokens.
- `commands.ts` exports one strict envelope schema per client message, the discriminated command
  union, and the eight Vertical Slice intervention variants. Only biological relocation accepts a
  parameter (`destinationCellId`); every other intervention has a strict empty parameter object.
- `errors.ts` exports the v1 error model, command acknowledgements/rejections, and safe session
  notices.
- `state.ts` exports the concrete `@colyseus/schema` v4 room classes, role view tags, the server-state
  factory, field-count inspection, and the pre-encode number invariant.
- `dto.ts` exports deeply readonly client projection interfaces. React and Phaser consume mapped
  DTO snapshots, never mutable `Schema` instances.

Web code must import constants, DTOs, HTTP contracts, commands, errors, and validation from the
client-safe `@terrarium/game-protocol/client` subpath. It includes the complete readonly
`TerrariumRoomStateProjection` structural contract but never loads concrete Colyseus schemas or
their decorators. Only server code and schema tests that need concrete state classes use the root
`@terrarium/game-protocol` export. Consumers must not deep-import `src/**`.

Both successful create and join responses explicitly return a server-issued `seatId` constrained to
`SEAT_IDS`. The client uses it only to select its local `mySession` projection; it must not infer a
seat from the Colyseus `sessionId`, participant order, or whether it created or joined the room.
Server authorization must use the trusted server-side client binding and must never trust a
client-returned `seatId`.

Each public cell carries an explicit zero-based `coordinate` constrained to the 7x7 grid, and every
visible entity group carries its stable `groupId`; renderers must not use `contentId` as instance
identity because multiple groups can share content. Public playback events may carry
`actorGroupId`/`targetGroupId` for movement or single-group cues. These references are emitted only
by the server's public projector and do not grant access to private simulation state.

The public Study projection carries the authoritative intervention catalog used to render tools:
role, target kind, capacity cost, player text, and the current public `eligibleTargetIds`. The UI
must not derive target eligibility from world state. A no-intervention tool uses an empty target list
because it requires no target. The catalog contains no private suitability or model parameters.

The root `outcome` projection is always present. Before completion it has `status="NONE"`, the
neutral default `outcome="INCONCLUSIVE"`, and empty descriptive arrays. Only a completed room may
publish `status="FINAL"`, and every completed room must do so; its outcome is qualitative and does
not expose win/loss thresholds or internal evaluation parameters.

## Private views and role binding

Create server state with `createTerrariumRoomState()`. A newly joined client receives its own
`createUnassignedStateView()`, which exposes only untagged public state. After the first successful
role selection, the server calls `bindStateViewRole(view, state, role)` exactly once.
`ROLE_BINDING_POLICY` is `LOCK_ON_FIRST_SELECTION`: the helper throws `RoleViewAlreadyBoundError`
with `code="ROLE_LOCKED"` if a bound view is assigned again, so it cannot switch tags or roles for
the lifetime of the room.

The binding helper adds the root, the selected private root, its report collection, and any existing
report entries. These explicit additions are required by the locked `@colyseus/schema` 4.0.30 when
a view is bound after the initial public snapshot; omitting them leaves collection reference IDs or
existing entries unavailable to the client and to later patches.

The private root fields intentionally have no constructor defaults. This keeps them structurally
absent when a decoder did not receive the corresponding bytes. The server factory attaches both
private projections explicitly.

Before an atomic projection commit, call `assertEncodableRoomState()` so `NaN`, infinity, negative
zero, fractions, unsafe integers, and public coordinates outside `0..6` fail instead of being
normalized by the Colyseus encoder.

## Recovery boundary

`liveReconnectionTokenSchema` validates only the current Colyseus `roomId:token` credential used by
`Client.reconnect()` during the 120-second live grace period. There is no checkpoint, save, durable
resume, migration, protocol downgrade, or compatibility API.
