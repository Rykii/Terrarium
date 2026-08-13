import { Component, type ErrorInfo, type ReactNode } from 'react';

import { Button, Panel } from '@terrarium/ui-system';

interface ApplicationErrorBoundaryProps {
  readonly children: ReactNode;
  readonly onReturnHome: () => void;
}

interface ApplicationErrorBoundaryState {
  readonly failed: boolean;
}

/** Last-resort React render boundary with an explicit safe-home recovery path. */
export class ApplicationErrorBoundary extends Component<
  ApplicationErrorBoundaryProps,
  ApplicationErrorBoundaryState
> {
  public state: ApplicationErrorBoundaryState = { failed: false };

  public static getDerivedStateFromError(): ApplicationErrorBoundaryState {
    return { failed: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    // Runtime details deliberately stay in browser diagnostics; the player-facing boundary never
    // renders stack traces, capabilities, room IDs, or projection payloads.
    void error;
    void info;
  }

  private readonly returnHome = (): void => {
    this.setState({ failed: false });
    this.props.onReturnHome();
  };

  public render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children;
    }
    return (
      <main className="tr-application-state" role="alert">
        <Panel heading="网页没有完成显示">
          <p>
            当前 Study
            画面遇到浏览器资源错误。尚未确认的操作不会执行；可以重新载入网页尝试恢复，或安全返回首页。
          </p>
          <div className="tr-application-state__actions">
            <Button onClick={() => globalThis.location.reload()} variant="secondary">
              重新载入
            </Button>
            <Button onClick={this.returnHome} variant="danger">
              结束并返回首页
            </Button>
          </div>
        </Panel>
      </main>
    );
  }
}
