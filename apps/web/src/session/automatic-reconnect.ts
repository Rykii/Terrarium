import { SchemaSerializer, type Room } from '@colyseus/sdk';

type StateConstructor = new () => unknown;
type DecoderConstructor = new (state: unknown) => SchemaSerializer['decoder'];

function resetSchemaSerializer<State>(room: Room<unknown, State>): void {
  const previousSerializer = room.serializer;
  if (!(previousSerializer instanceof SchemaSerializer)) {
    throw new TypeError('Terrarium rooms require the Colyseus schema serializer');
  }

  const State = previousSerializer.state.constructor as StateConstructor;
  const Decoder = previousSerializer.decoder.constructor as DecoderConstructor;
  previousSerializer.teardown();

  const state = new State();
  const serializer = new SchemaSerializer();
  serializer.state = state;
  serializer.decoder = new Decoder(state);
  (room as unknown as { serializer: SchemaSerializer }).serializer = serializer;
}

export function installAutomaticReconnectDecoderReset<State>(
  room: Room<unknown, State>,
): () => void {
  const resetDecoder = (): void => resetSchemaSerializer(room);
  let installed = true;

  room.onDrop(resetDecoder);
  return () => {
    if (installed) {
      room.onDrop.remove(resetDecoder);
      installed = false;
    }
  };
}
