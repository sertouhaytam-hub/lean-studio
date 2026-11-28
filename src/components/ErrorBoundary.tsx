import { Component, type ReactNode } from "react";

interface Props {
  /** Clears the error when this changes, e.g. after the data is edited. */
  resetKey: string;
  fallback: (message: string) => ReactNode;
  children: ReactNode;
}

/** Keeps one broken visual from taking down the whole app. */
export class ErrorBoundary extends Component<Props, { message: string | null }> {
  state = { message: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.message !== null) this.setState({ message: null });
  }

  render() {
    return this.state.message !== null ? this.props.fallback(this.state.message) : this.props.children;
  }
}
