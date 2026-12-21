import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E8E4DC] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#A93D1B]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="font-display text-xl font-semibold text-[#1F1C18]">
                Something went wrong
              </h1>
            </div>
            <p className="text-sm text-[#57524A] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#C84B24] hover:bg-[#A93D1B] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload TasteMap AI</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
