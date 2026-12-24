// 그리기 오류를 한 영역 안에서 처리한다.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './motion/button/base';
type Props = {
  children: ReactNode;
  resetKey?: string;
  restart?: () => void;
  message: string;
  retryLabel: string;
  fallback?: ReactNode;
};
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    /* 사용자 내용은 기록하지 않는다. */
  }
  componentDidUpdate(previous: Props) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed)
      this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <div role="alert" className="flex flex-col items-center gap-2 p-4">
        <span>{this.props.message}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={this.props.restart ?? (() => this.setState({ failed: false }))}
        >
          {this.props.retryLabel}
        </Button>
      </div>
    );
  }
}
