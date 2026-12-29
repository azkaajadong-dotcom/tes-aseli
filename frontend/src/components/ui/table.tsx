import * as React from "react";
import { cn } from "@/lib/utils";

export type TableContainerProps = React.HTMLAttributes<HTMLDivElement>;

/**
 * Rounded, bordered scroll wrapper for a Table. Scrolls horizontally on narrow
 * screens instead of squeezing columns.
 */
export function TableContainer({ className, ...props }: TableContainerProps) {
  return <div className={cn("overflow-x-auto rounded-lg border border-border bg-surface", className)} {...props} />;
}

export type TableProps = React.TableHTMLAttributes<HTMLTableElement>;

/** Semantic table, full width, collapsed borders. Always pair with a TableCaption (visible or srOnly). */
export function Table({ className, ...props }: TableProps) {
  return <table className={cn("w-full border-collapse text-body", className)} {...props} />;
}

export type TableHeaderProps = React.HTMLAttributes<HTMLTableSectionElement>;

/** Table head row group on the sunken fill. */
export function TableHeader({ className, ...props }: TableHeaderProps) {
  return <thead className={cn("bg-sunken", className)} {...props} />;
}

export type TableBodyProps = React.HTMLAttributes<HTMLTableSectionElement>;

/** Table body. Removes the bottom hairline from its last row so it meets the container border cleanly. */
export function TableBody({ className, ...props }: TableBodyProps) {
  return <tbody className={cn("[&>tr:last-child]:border-b-0", className)} {...props} />;
}

export interface TableRowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  /** Adds a hover fill for rows that open a detail view or link elsewhere. */
  interactive?: boolean;
}

/** Table row with a bottom hairline separator. */
export function TableRow({ interactive = false, className, ...props }: TableRowProps) {
  return (
    <tr
      className={cn(
        "border-b border-border",
        interactive && "transition-colors duration-150 ease-out hover:bg-hover",
        className,
      )}
      {...props}
    />
  );
}

export type TableHeadProps = React.ThHTMLAttributes<HTMLTableCellElement>;

/** Column header cell. Defaults to scope="col"; pass scope="row" for row headers. */
export function TableHead({ className, scope = "col", ...props }: TableHeadProps) {
  return (
    <th
      scope={scope}
      className={cn("whitespace-nowrap px-4 py-3 text-left text-small font-semibold text-fg-secondary", className)}
      {...props}
    />
  );
}

export type TableCellProps = React.TdHTMLAttributes<HTMLTableCellElement>;

/** Data cell, top-aligned for multi-line content. Add `tabular` for numeric columns. */
export function TableCell({ className, ...props }: TableCellProps) {
  return <td className={cn("px-4 py-3 align-top text-fg", className)} {...props} />;
}

export interface TableCaptionProps extends React.HTMLAttributes<HTMLTableCaptionElement> {
  /** Hide the caption visually but keep it as the table's accessible name. */
  srOnly?: boolean;
}

/** Table caption, placed before TableHeader inside Table. Visible by default; use srOnly to hide it. */
export function TableCaption({ srOnly = false, className, ...props }: TableCaptionProps) {
  return (
    <caption
      className={cn(srOnly ? "sr-only" : "px-4 py-3 text-left text-small text-fg-secondary", className)}
      {...props}
    />
  );
}
