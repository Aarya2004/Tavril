/**
 * ErrorBoundary.test.ts
 *
 * Unit tests for the ErrorBoundary class component.
 * Tests the static method and instance methods directly — no JSDOM needed.
 */

jest.mock('react', () => {
  class Component {
    props: Record<string, unknown> = {};
    state: Record<string, unknown> = {};
    setState(partial: Record<string, unknown>): void {
      this.state = { ...this.state, ...partial };
    }
  }
  return {
    Component,
    createElement: jest.fn(),
    default: { Component },
  };
});

jest.mock('react-native', () => ({
  View: 'View',
  Text: 'Text',
  TouchableOpacity: 'TouchableOpacity',
  StyleSheet: { create: (s: unknown) => s },
}));

// Import AFTER mocks — resolves to src/components/ErrorBoundary.tsx
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ErrorBoundary } = require('../../ErrorBoundary');

// ---------------------------------------------------------------------------
// getDerivedStateFromError
// ---------------------------------------------------------------------------

describe('ErrorBoundary.getDerivedStateFromError', () => {
  it('returns hasError=true for an Error instance', () => {
    const state = ErrorBoundary.getDerivedStateFromError(new Error('boom'));
    expect(state.hasError).toBe(true);
    expect(state.errorMessage).toBe('boom');
  });

  it('returns hasError=true for a plain string error', () => {
    const state = ErrorBoundary.getDerivedStateFromError('string error');
    expect(state.hasError).toBe(true);
    expect(state.errorMessage).toBe('string error');
  });

  it('returns hasError=true for an arbitrary object', () => {
    const state = ErrorBoundary.getDerivedStateFromError({ code: 42 });
    expect(state.hasError).toBe(true);
    expect(state.errorMessage).toBe('[object Object]');
  });

  it('returns a generic message for null', () => {
    const state = ErrorBoundary.getDerivedStateFromError(null);
    expect(state.hasError).toBe(true);
    expect(state.errorMessage).toBe('An unexpected error occurred.');
  });

  it('returns a generic message for undefined', () => {
    const state = ErrorBoundary.getDerivedStateFromError(undefined);
    expect(state.hasError).toBe(true);
    expect(state.errorMessage).toBe('An unexpected error occurred.');
  });
});

// ---------------------------------------------------------------------------
// componentDidCatch
// ---------------------------------------------------------------------------

describe('ErrorBoundary.componentDidCatch', () => {
  it('does not throw when __DEV__ is not defined in Node environment', () => {
    const instance = new ErrorBoundary();
    expect(() => {
      instance.componentDidCatch(new Error('test'), { componentStack: '' });
    }).not.toThrow();
  });

  it('does not throw when __DEV__ is false (production build simulation)', () => {
    (global as Record<string, unknown>).__DEV__ = false;
    const instance = new ErrorBoundary();
    expect(() => {
      instance.componentDidCatch(new Error('prod error'), { componentStack: 'at X' });
    }).not.toThrow();
    delete (global as Record<string, unknown>).__DEV__;
  });
});

// ---------------------------------------------------------------------------
// handleRetry
// ---------------------------------------------------------------------------

describe('ErrorBoundary.handleRetry', () => {
  it('resets hasError to false and clears errorMessage', () => {
    const instance = new ErrorBoundary();
    instance.state = { hasError: true, errorMessage: 'boom' };
    instance.props = { children: null };
    instance.handleRetry();
    expect(instance.state.hasError).toBe(false);
    expect(instance.state.errorMessage).toBe('');
  });

  it('calls onRetry prop when provided', () => {
    const onRetry = jest.fn();
    const instance = new ErrorBoundary();
    instance.props = { children: null, onRetry };
    instance.state = { hasError: true, errorMessage: '' };
    instance.handleRetry();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('does not throw when onRetry is not provided', () => {
    const instance = new ErrorBoundary();
    instance.props = { children: null };
    instance.state = { hasError: true, errorMessage: '' };
    expect(() => instance.handleRetry()).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Export shape
// ---------------------------------------------------------------------------

describe('ErrorBoundary exports', () => {
  it('is defined as a named export', () => {
    expect(ErrorBoundary).toBeDefined();
  });

  it('has a static getDerivedStateFromError method', () => {
    expect(typeof ErrorBoundary.getDerivedStateFromError).toBe('function');
  });

  it('has a componentDidCatch instance method', () => {
    const instance = new ErrorBoundary();
    expect(typeof instance.componentDidCatch).toBe('function');
  });

  it('has a handleRetry instance method', () => {
    const instance = new ErrorBoundary();
    expect(typeof instance.handleRetry).toBe('function');
  });
});
