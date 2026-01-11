'use client';

import React, { useState } from 'react';
import { Download, FileText, FileSpreadsheet, FileJson, ChevronDown } from 'lucide-react';
import { Button } from './button';
import { cn } from '@/lib/utils/cn';
import { exportData, ExportFormat } from '@/lib/utils/export';

interface ExportDropdownProps {
  data: unknown[];
  filename: string;
  columns?: { key: string; label: string }[];
  className?: string;
  variant?: 'default' | 'outline' | 'ghost';
  size?: 'sm' | 'default' | 'lg';
  disabled?: boolean;
}

const exportOptions = [
  { format: 'csv' as ExportFormat, label: 'CSV', icon: FileSpreadsheet, description: 'Spreadsheet format' },
  { format: 'json' as ExportFormat, label: 'JSON', icon: FileJson, description: 'Data format' },
  { format: 'pdf' as ExportFormat, label: 'PDF', icon: FileText, description: 'Print format' },
];

export function ExportDropdown({
  data,
  filename,
  columns,
  className,
  variant = 'outline',
  size = 'default',
  disabled = false,
}: ExportDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async (format: ExportFormat) => {
    setIsExporting(true);
    setIsOpen(false);

    try {
      // Small delay to show loading state
      await new Promise(resolve => setTimeout(resolve, 100));
      exportData({ filename, format, data, columns });
    } catch (error) {
      console.error('Export failed:', error);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className={cn('relative', className)}>
      <Button
        variant={variant}
        size={size}
        disabled={disabled || isExporting || data.length === 0}
        onClick={() => setIsOpen(!isOpen)}
        className="gap-2"
      >
        <Download className={cn('h-4 w-4', isExporting && 'animate-bounce')} />
        {isExporting ? 'Exporting...' : 'Export'}
        <ChevronDown className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} />
      </Button>

      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          {/* Dropdown */}
          <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 z-50 overflow-hidden">
            <div className="p-2">
              <p className="px-3 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                Export Format
              </p>
              {exportOptions.map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.format}
                    onClick={() => handleExport(option.format)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-left"
                  >
                    <div className="w-8 h-8 bg-slate-100 dark:bg-slate-700 rounded-lg flex items-center justify-center">
                      <Icon className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                    </div>
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white text-sm">
                        {option.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {option.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="px-4 py-2 bg-slate-50 dark:bg-slate-700/50 border-t border-slate-200 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {data.length} record{data.length !== 1 ? 's' : ''} will be exported
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default ExportDropdown;
