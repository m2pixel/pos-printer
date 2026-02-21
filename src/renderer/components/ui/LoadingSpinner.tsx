interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  color?: 'primary' | 'success' | 'error' | 'warning' | 'text';
  text?: string;
}

export default function LoadingSpinner({
  size = 'md',
  className = '',
  color = 'primary',
  text,
}: LoadingSpinnerProps) {
  const sizeClasses = {
    sm: 'w-4 h-4 border-2',
    md: 'w-8 h-8 border-2',
    lg: 'w-12 h-12 border-3',
    xl: 'w-16 h-16 border-4',
  };

  const colorClasses = {
    primary: 'border-primary/30 border-t-primary',
    success: 'border-success/30 border-t-success',
    error: 'border-error/30 border-t-error',
    warning: 'border-warning/30 border-t-warning',
    text: 'border-text-muted/30 border-t-text',
  };

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <div
        className={`${sizeClasses[size]} ${colorClasses[color]} rounded-full animate-spin`}
        role="status"
        aria-label="Loading"
      >
        <span className="sr-only">Duke ngarkuar...</span>
      </div>
      {text && (
        <p className={`mt-3 text-sm font-medium text-text-muted ${size === 'sm' ? 'text-xs' : ''}`}>
          {text}
        </p>
      )}
    </div>
  );
}

