import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan tak terduga pada antarmuka.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0D1219] text-[#F1F5F9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#141B24] border border-slate-800 rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-rose-400">
              Gangguan Aplikasi Terdeteksi
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium bg-[#14B8A6] text-[#042F2E] rounded-lg hover:bg-[#2DD4BF] transition-colors"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
