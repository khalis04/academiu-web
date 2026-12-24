import React from 'react';
import * as Sentry from '@sentry/react';

export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { failed: false };
    }

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error, info) {
        // Keep the console useful in development; no stack trace is shown to the user.
        console.error('Unhandled UI error', error, info?.componentStack);
        if (import.meta.env.PROD) Sentry.captureException(error);
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div className="min-h-dvh flex items-center justify-center bg-[#09152E] px-6 text-center">
                <div className="max-w-md space-y-4">
                    <h1 className="text-xl font-black text-[#FAF6EE]">Something broke</h1>
                    <p className="text-sm text-[#A9B8D6]">
                        The page hit an unexpected error. Your saved progress is safe.
                    </p>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="rounded-xl bg-[#D8B878] px-5 py-2.5 text-sm font-bold text-[#09152E] hover:bg-[#F5D78E]"
                    >
                        Reload
                    </button>
                </div>
            </div>
        );
    }
}
