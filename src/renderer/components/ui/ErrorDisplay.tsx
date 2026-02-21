import { AlertCircle, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';

interface ErrorDisplayProps {
  title?: string;
  message: string;
  error?: Error | string;
  onRetry?: () => void;
  retryText?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
  className?: string;
}

export default function ErrorDisplay({
  title = 'Ndodhi një gabim',
  message,
  error,
  onRetry,
  retryText = 'Provoni përsëri',
  dismissible = false,
  onDismiss,
  className = '',
}: ErrorDisplayProps) {
  const [isDismissed, setIsDismissed] = useState(false);

  const handleDismiss = () => {
    setIsDismissed(true);
    if (onDismiss) {
      onDismiss();
    }
  };

  if (isDismissed) return null;

  const getUserFriendlyMessage = () => {
    if (typeof error === 'string') return error;
    if (error?.message) {
      const errorMessage = error.message.toLowerCase();
      if (errorMessage.includes('network') || errorMessage.includes('fetch')) {
        return 'Probleme me lidhjen. Ju lutemi kontrolloni lidhjen tuaj me internetin.';
      }
      if (errorMessage.includes('timeout')) {
        return 'Koha e pritjes skadoi. Ju lutemi provoni përsëri.';
      }
      return error.message;
    }
    return message;
  };

  return (
    <div
      className={`bg-error/10 border border-error/30 rounded-xl p-4 shadow-sm ${className}`}
      role="alert"
    >
      <div className="flex items-start space-x-3">
        <div className="flex-shrink-0 mt-0.5">
          <AlertCircle className="w-5 h-5 text-error" />
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold text-error mb-1">{title}</h4>
          <p className="text-sm text-text">{getUserFriendlyMessage()}</p>
        </div>
        <div className="flex items-start space-x-2 flex-shrink-0">
          {onRetry && (
            <button
              onClick={onRetry}
              className="p-1.5 rounded-lg text-error hover:bg-error/20 transition-colors"
              title={retryText}
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
          {dismissible && (
            <button
              onClick={handleDismiss}
              className="p-1.5 rounded-lg text-text-muted hover:bg-surface/80 transition-colors"
              title="Mbyll"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

