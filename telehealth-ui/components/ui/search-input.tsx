'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

interface SearchInputProps {
  value?: string;
  onChange?: (value: string) => void;
  onSearch?: (value: string) => void;
  placeholder?: string;
  className?: string;
  debounceMs?: number;
  isLoading?: boolean;
  autoFocus?: boolean;
  showClearButton?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function SearchInput({
  value: controlledValue,
  onChange,
  onSearch,
  placeholder = 'Search...',
  className,
  debounceMs = 300,
  isLoading = false,
  autoFocus = false,
  showClearButton = true,
  size = 'md',
}: SearchInputProps) {
  const [internalValue, setInternalValue] = useState(controlledValue || '');
  const value = controlledValue !== undefined ? controlledValue : internalValue;

  // Debounced search
  useEffect(() => {
    if (!onSearch || debounceMs === 0) return;

    const timer = setTimeout(() => {
      if (value.trim()) {
        onSearch(value);
      }
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [value, onSearch, debounceMs]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInternalValue(newValue);
    onChange?.(newValue);
  }, [onChange]);

  const handleClear = useCallback(() => {
    setInternalValue('');
    onChange?.('');
  }, [onChange]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onSearch) {
      onSearch(value);
    }
    if (e.key === 'Escape') {
      handleClear();
    }
  }, [value, onSearch, handleClear]);

  const sizeClasses = {
    sm: 'h-8 text-sm pl-8 pr-8',
    md: 'h-10 text-sm pl-10 pr-10',
    lg: 'h-12 text-base pl-12 pr-12',
  };

  const iconSizes = {
    sm: 'h-3.5 w-3.5',
    md: 'h-4 w-4',
    lg: 'h-5 w-5',
  };

  const iconPositions = {
    sm: 'left-2.5',
    md: 'left-3',
    lg: 'left-4',
  };

  return (
    <div className={cn('relative', className)}>
      <Search
        className={cn(
          'absolute top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none',
          iconSizes[size],
          iconPositions[size]
        )}
      />
      <input
        type="text"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={cn(
          'w-full rounded-lg border border-slate-200 dark:border-slate-600',
          'bg-white dark:bg-slate-800',
          'text-slate-900 dark:text-white',
          'placeholder:text-slate-400 dark:placeholder:text-slate-500',
          'focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500',
          'transition-all duration-200',
          sizeClasses[size]
        )}
      />
      {isLoading ? (
        <Loader2
          className={cn(
            'absolute right-3 top-1/2 -translate-y-1/2 text-teal-500 animate-spin',
            iconSizes[size]
          )}
        />
      ) : showClearButton && value ? (
        <button
          onClick={handleClear}
          className={cn(
            'absolute right-3 top-1/2 -translate-y-1/2',
            'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300',
            'transition-colors'
          )}
        >
          <X className={iconSizes[size]} />
        </button>
      ) : null}
    </div>
  );
}

export default SearchInput;
