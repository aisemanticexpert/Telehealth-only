'use client';

import React from 'react';
import { X, Copy, ExternalLink, Download } from 'lucide-react';
import { Button } from './button';
import { Badge } from './badge';
import { cn } from '@/lib/utils/cn';

interface DetailField {
  label: string;
  value: React.ReactNode;
  type?: 'text' | 'badge' | 'link' | 'code' | 'list';
  badgeColor?: string;
}

interface DetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  fields: DetailField[];
  actions?: React.ReactNode;
  onExport?: () => void;
  className?: string;
}

export function DetailModal({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  fields,
  actions,
  onExport,
  className,
}: DetailModalProps) {
  if (!isOpen) return null;

  const handleCopy = (value: string) => {
    navigator.clipboard.writeText(value);
  };

  const renderFieldValue = (field: DetailField) => {
    const { value, type = 'text', badgeColor } = field;

    if (value === null || value === undefined) {
      return <span className="text-slate-400 italic">Not available</span>;
    }

    switch (type) {
      case 'badge':
        return (
          <Badge
            style={badgeColor ? { backgroundColor: badgeColor } : undefined}
            className={cn(!badgeColor && 'bg-teal-500', 'text-white')}
          >
            {value}
          </Badge>
        );

      case 'link':
        return (
          <a
            href={String(value)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1"
          >
            {value}
            <ExternalLink className="h-3 w-3" />
          </a>
        );

      case 'code':
        return (
          <div className="relative">
            <pre className="bg-slate-100 dark:bg-slate-700 rounded-lg p-3 text-xs overflow-x-auto text-slate-800 dark:text-slate-200">
              {String(value)}
            </pre>
            <button
              onClick={() => handleCopy(String(value))}
              className="absolute top-2 right-2 p-1 hover:bg-slate-200 dark:hover:bg-slate-600 rounded"
              title="Copy to clipboard"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500" />
            </button>
          </div>
        );

      case 'list':
        if (Array.isArray(value)) {
          return (
            <ul className="space-y-1">
              {value.map((item, idx) => (
                <li key={idx} className="text-slate-700 dark:text-slate-300 text-sm flex items-center gap-2">
                  <span className="w-1.5 h-1.5 bg-teal-500 rounded-full" />
                  {item}
                </li>
              ))}
            </ul>
          );
        }
        return <span className="text-slate-700 dark:text-slate-300">{value}</span>;

      default:
        return <span className="text-slate-700 dark:text-slate-300">{value}</span>;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className={cn(
          'relative bg-white dark:bg-slate-800 rounded-2xl shadow-2xl',
          'w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col',
          className
        )}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 bg-gradient-to-r from-slate-50 to-teal-50/50 dark:from-slate-800 dark:to-teal-900/20">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              {icon && (
                <div className="w-10 h-10 bg-gradient-to-br from-teal-400 to-emerald-500 rounded-xl flex items-center justify-center text-white">
                  {icon}
                </div>
              )}
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{title}</h2>
                {subtitle && (
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 flex items-center justify-center transition-colors shadow-sm"
            >
              <X className="h-4 w-4 text-slate-500" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="space-y-4">
            {fields.map((field, index) => (
              <div key={index} className="space-y-1">
                <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                  {field.label}
                </label>
                <div>{renderFieldValue(field)}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {onExport && (
              <Button variant="outline" size="sm" onClick={onExport} className="gap-2">
                <Download className="h-4 w-4" />
                Export
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {actions}
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DetailModal;
