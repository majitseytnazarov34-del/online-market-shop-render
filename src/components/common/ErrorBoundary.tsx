import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  retryLabel?: string;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full min-h-[240px] flex flex-col items-center justify-center p-5 text-center bg-slate-50 dark:bg-[#1c1c20] text-slate-800 dark:text-zinc-200 rounded-2xl border border-red-200 dark:border-red-500/30">
          <div className="w-11 h-11 rounded-2xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 flex items-center justify-center mb-3">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
            {this.props.fallbackTitle || 'Ko‘rinishni yuklashda xatolik yuz berdi'}
          </h4>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-xs mb-4 leading-relaxed">
            {this.props.fallbackMessage ||
              'Kiritilgan ma’lumotlardan biri noto‘g‘ri formatda bo‘lishi mumkin. Maydonlarni tekshiring yoki qayta urinib ko‘ring.'}
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{this.props.retryLabel || 'Qayta yuklash'}</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
