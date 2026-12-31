import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f8faf9] p-6">
          <div className="max-w-lg w-full bg-white border border-[#e3eae6] rounded-xl p-6 space-y-4">
            <h1 className="text-2xl font-semibold text-[#064e3b]">Something interrupted the workspace</h1>
            <p className="text-sm text-[#4b635b] break-words">{this.state.message}</p>
            <button
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium bg-[#064e3b] text-white rounded-lg hover:bg-[#047857] transition-colors"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
