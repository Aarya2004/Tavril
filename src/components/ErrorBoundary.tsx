/**
 * ErrorBoundary — React class component that catches errors thrown by any
 * child component during rendering, lifecycle methods, or constructors.
 *
 * Wraps PhoneCallUI in App.tsx so Cactus native inference crashes produce a
 * recoverable card instead of a white-screen.
 *
 * Cannot be a hook — React error boundary semantics require a class component.
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';

interface Props {
  children: React.ReactNode;
  /** Label for the retry button. Defaults to "Try again". */
  retryLabel?: string;
  /** Called before resetting error state — useful to re-trigger model init. */
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): State {
    let msg = 'An unexpected error occurred.';
    if (error instanceof Error) {
      msg = error.message;
    } else if (typeof error === 'string') {
      msg = error;
    } else if (error !== null && error !== undefined && typeof error === 'object') {
      msg = String(error);
    }
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      // eslint-disable-next-line no-console
      console.error('[ErrorBoundary] caught:', error, info.componentStack);
    }
  }

  handleRetry = (): void => {
    this.props.onRetry?.();
    this.setState({ hasError: false, errorMessage: '' });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { retryLabel = 'Try again' } = this.props;

    return (
      <View style={styles.container} accessibilityRole="alert">
        <View style={styles.card}>
          <View style={styles.iconWrapper}>
            <Text style={styles.icon}>!</Text>
          </View>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>
            A component failed to render. Your session is still active.
          </Text>
          {typeof __DEV__ !== 'undefined' && __DEV__ && this.state.errorMessage ? (
            <Text style={styles.devDetail} numberOfLines={4}>
              {this.state.errorMessage}
            </Text>
          ) : null}
          <TouchableOpacity
            style={styles.retryButton}
            onPress={this.handleRetry}
            activeOpacity={0.8}
            accessibilityLabel={retryLabel}
            accessibilityRole="button"
          >
            <Text style={styles.retryLabel}>{retryLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F4EDE0',
    padding: 24,
  },
  card: {
    backgroundColor: '#FAF5EA',
    borderRadius: 16,
    padding: 28,
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  iconWrapper: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#C25A3E',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  icon: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1F1913',
    lineHeight: 32,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: '#F9FAFB',
    marginBottom: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    color: '#6B5E4F',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 20,
  },
  devDetail: {
    fontSize: 11,
    color: '#C25A3E',
    backgroundColor: '#F4EDE0',
    borderRadius: 6,
    padding: 8,
    width: '100%',
    marginBottom: 16,
    fontFamily: 'monospace',
  },
  retryButton: {
    backgroundColor: '#2F4A3A',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
  },
  retryLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F1913',
  },
});
