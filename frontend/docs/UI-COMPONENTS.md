# UI primitives — API reference (generated from source)

Import from `@/components/ui/<file>`. Read the file for full JSDoc. All are token-styled and support light/dark.

## accordion.tsx
- exports: Accordion, AccordionItem, AccordionTrigger, AccordionContent
- types: AccordionItemProps, AccordionTriggerProps, AccordionContentProps

## alert.tsx
- exports: Alert
- types: AlertTone, AlertProps
- AlertProps: { tone: AlertTone; title?: React.ReactNode; children?: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode; onDismiss?: () => void; className?: string; }

## avatar.tsx
- exports: AVATAR_TINTS, avatarSizeClasses, avatarTint, Avatar, AvatarGroup
- types: AvatarTint, AvatarSize, AvatarProps, AvatarPerson, AvatarGroupProps
- AvatarProps: { name: string; tint?: AvatarTint; src?: string; size?: AvatarSize; label?: string; className?: string; }
- AvatarGroupProps: { people: AvatarPerson[]; max?: number; size?: AvatarSize; className?: string; }

## badge.tsx
- exports: badgeVariants, Badge
- types: BadgeTone, BadgeSize, BadgeProps
- BadgeProps: { icon?: LucideIcon; }

## breadcrumbs.tsx
- exports: Breadcrumbs
- types: BreadcrumbItem, BreadcrumbsProps
- BreadcrumbsProps: { items: BreadcrumbItem[]; className?: string; }

## button.tsx
- exports: buttonVariants, Button
- types: ButtonProps
- ButtonProps: { asChild?: boolean; loading?: boolean; loadingLabel?: string; leadingIcon?: LucideIcon; trailingIcon?: LucideIcon; ref?: React.Ref<HTMLButtonElement>; }

## card.tsx
- exports: cardVariants, Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, CardLink
- types: CardElement, CardProps, CardHeaderProps, CardTitleProps, CardDescriptionProps, CardContentProps, CardFooterProps, CardLinkProps
- CardProps: { as?: CardElement; interactive?: boolean; padding?: VariantProps<typeof cardVariants>["padding"]; tone?: VariantProps<typeof cardVariants>["tone"]; className?: string; }
- CardTitleProps: { as?: "h2" | "h3" | "h4"; }

## checkbox.tsx
- exports: Checkbox, CheckboxField
- types: CheckboxProps, CheckboxFieldProps
- CheckboxProps: { invalid?: boolean; className?: string; }
- CheckboxFieldProps: { label: React.ReactNode; description?: React.ReactNode; checked?: boolean; onCheckedChange?: (checked: boolean) => void; disabled?: boolean; id?: string; required?: boolean; className?: string; }

## collapsible.tsx
- exports: Collapsible, CollapsibleTrigger, CollapsibleContent
- types: CollapsibleContentProps

## confirm-dialog.tsx
- exports: ConfirmDialog
- types: ConfirmDialogProps
- ConfirmDialogProps: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: React.ReactNode; confirmLabel: string; cancelLabel?: string; tone?: "default" | "destructive"; onConfirm: () => void | Promise<void>; confirmDisabled?: boolean; children?: React.ReactNode; }

## description-list.tsx
- exports: DescriptionList
- types: DescriptionListItem, DescriptionListProps
- DescriptionListProps: { items: DescriptionListItem[]; layout?: "stacked" | "inline" | "grid"; className?: string; }

## dialog.tsx
- exports: Dialog, DialogTrigger, DialogClose, dialogOverlayVariants, dialogContentVariants, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter
- types: DialogContentProps, DialogHeaderProps, DialogTitleProps, DialogDescriptionProps, DialogBodyProps, DialogFooterProps
- DialogContentProps: { size?: VariantProps<typeof dialogContentVariants>["size"]; hideClose?: boolean; className?: string; }

## dropdown-menu.tsx
- exports: DropdownMenu, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuGroup, DropdownMenuSub, DropdownMenuRadioGroup, DropdownMenuContent, DropdownMenuItem, DropdownMenuCheckboxItem, DropdownMenuRadioItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSubTrigger, DropdownMenuSubContent
- types: DropdownMenuContentProps, DropdownMenuItemProps, DropdownMenuCheckboxItemProps, DropdownMenuRadioItemProps, DropdownMenuLabelProps, DropdownMenuSeparatorProps, DropdownMenuSubTriggerProps, DropdownMenuSubContentProps
- DropdownMenuContentProps: { className?: string; }
- DropdownMenuItemProps: { icon?: LucideIcon; shortcut?: string; tone?: "default" | "danger"; inset?: boolean; className?: string; children?: React.ReactNode; }
- DropdownMenuCheckboxItemProps: { className?: string; children?: React.ReactNode; }
- DropdownMenuRadioItemProps: { className?: string; children?: React.ReactNode; }
- DropdownMenuSubTriggerProps: { icon?: LucideIcon; inset?: boolean; className?: string; children?: React.ReactNode; }
- DropdownMenuSubContentProps: { className?: string; }

## empty-state.tsx
- exports: EmptyState
- types: EmptyStateProps
- EmptyStateProps: { icon: LucideIcon; title: string; description?: React.ReactNode; action?: React.ReactNode; secondaryAction?: React.ReactNode; size?: "sm" | "md" | "lg"; align?: "center" | "start"; className?: string; }

## error-state.tsx
- exports: ErrorState
- types: ErrorStateProps
- ErrorStateProps: { title?: string; description?: React.ReactNode; onRetry?: () => void; retryLabel?: string; details?: string; action?: React.ReactNode; className?: string; }

## field.tsx
- exports: Field, Fieldset
- types: FieldCounter, FieldProps, FieldsetProps
- FieldProps: { label: ReactNode; description?: ReactNode; error?: string; required?: boolean; optional?: boolean; id?: string; counter?: FieldCounter; labelHidden?: boolean; className?: string; children: ReactElement; }
- FieldsetProps: { legend: ReactNode; description?: ReactNode; error?: string; required?: boolean; optional?: boolean; labelHidden?: boolean; className?: string; children: ReactNode; }

## file-upload.tsx
- exports: formatFileSize, FileUpload
- types: UploadedFile, FileUploadProps
- FileUploadProps: { files: UploadedFile[]; onFilesChange: (files: UploadedFile[]) => void; accept: string[]; maxSizeMB: number; maxFiles?: number; disabled?: boolean; label?: string; description?: string; className?: string; }

## filter-chip.tsx
- exports: FilterChip
- types: FilterChipProps
- FilterChipProps: { pressed: boolean; onPressedChange: (pressed: boolean) => void; icon?: LucideIcon; count?: number; children: React.ReactNode; disabled?: boolean; className?: string; }

## icon-button.tsx
- exports: iconButtonVariants, IconButton
- types: IconButtonProps
- IconButtonProps: { label: string; icon: LucideIcon; tooltip?: boolean; tooltipSide?: "top" | "right" | "bottom" | "left"; loading?: boolean; indicator?: React.ReactNode; asChild?: boolean; children?: React.ReactNode; ref?: React.Ref<HTMLButtonElement>; }

## input.tsx
- exports: inputBaseClasses, inputSizeClasses, Input
- types: InputSize, InputProps
- InputProps: { size?: InputSize; leading?: React.ReactNode; trailing?: React.ReactNode; invalid?: boolean; }

## kbd.tsx
- exports: Kbd
- types: KbdProps

## label.tsx
- exports: Label
- types: LabelProps
- LabelProps: { required?: boolean; optional?: boolean; }

## popover.tsx
- exports: Popover, PopoverTrigger, PopoverAnchor, PopoverClose, PopoverContent
- types: PopoverContentProps
- PopoverContentProps: { align?: "start" | "center" | "end"; side?: "top" | "right" | "bottom" | "left"; sideOffset?: number; collisionPadding?: number; className?: string; }

## progress.tsx
- exports: Progress, Stepper
- types: ProgressProps, StepperStep, StepperProps
- ProgressProps: { value: number; max?: number; label: string; showLabel?: boolean; showValue?: boolean; valueLabel?: string; size?: "sm" | "md"; tone?: "brand" | "success"; }
- StepperProps: { steps: StepperStep[]; current: number; orientation?: "horizontal" | "vertical"; className?: string; }

## radio-group.tsx
- exports: RadioGroup, RadioGroupItem, RadioField, RadioCardGroup, RadioCard
- types: RadioGroupProps, RadioGroupItemProps, RadioFieldProps, RadioCardGroupProps, RadioCardProps
- RadioFieldProps: { value: string; label: React.ReactNode; description?: React.ReactNode; disabled?: boolean; id?: string; className?: string; }
- RadioCardProps: { value: string; title: string; description?: React.ReactNode; icon?: LucideIcon; }

## search-input.tsx
- exports: SearchInput
- types: SearchInputProps
- SearchInputProps: { value: string; onValueChange: (value: string) => void; onSubmit?: (value: string) => void; placeholder?: string; size?: InputSize; shortcutHint?: string; }

## segmented-control.tsx
- exports: SegmentedControl
- types: SegmentedControlOption, SegmentedControlProps
- SegmentedControlProps: { value: string; onValueChange: (value: string) => void; options: SegmentedControlOption[]; "aria-label": string; size?: "sm" | "md"; className?: string; }

## select.tsx
- exports: Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel, SelectSeparator, SimpleSelect
- types: SelectTriggerProps, SelectValueProps, SelectContentProps, SelectItemProps, SelectGroupProps, SelectLabelProps, SelectSeparatorProps, SimpleSelectOption, SimpleSelectProps
- SelectTriggerProps: { size?: InputSize; invalid?: boolean; }
- SelectItemProps: { description?: React.ReactNode; }
- SimpleSelectProps: { value?: string; defaultValue?: string; onValueChange?: (value: string) => void; options: SimpleSelectOption[]; placeholder?: string; id?: string; name?: string; disabled?: boolean; invalid?: boolean; size?: InputSize; "aria-label"?: string; "aria-describedby"?: string; "aria-invalid"?: boolean | "false" | "true"; "aria-required"?: boolean | "false" | "true"; className?: string; }

## separator.tsx
- exports: Separator
- types: SeparatorProps

## sheet.tsx
- exports: Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetBody, SheetFooter
- types: SheetSide, SheetSize, SheetContentProps, SheetHeaderProps, SheetTitleProps, SheetDescriptionProps, SheetBodyProps, SheetFooterProps
- SheetContentProps: { side?: SheetSide; size?: SheetSize; hideClose?: boolean; className?: string; }

## skeleton.tsx
- exports: Skeleton, SkeletonText
- types: SkeletonProps, SkeletonTextProps
- SkeletonTextProps: { lines?: number; }

## spinner.tsx
- exports: Spinner
- types: SpinnerProps
- SpinnerProps: { size?: "xs" | "sm" | "md" | "lg"; label?: string; }

## switch.tsx
- exports: Switch, SwitchField
- types: SwitchProps, SwitchFieldProps
- SwitchFieldProps: { label: React.ReactNode; description?: React.ReactNode; checked?: boolean; onCheckedChange?: (checked: boolean) => void; disabled?: boolean; id?: string; className?: string; }

## table.tsx
- exports: TableContainer, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableCaption
- types: TableContainerProps, TableProps, TableHeaderProps, TableBodyProps, TableRowProps, TableHeadProps, TableCellProps, TableCaptionProps
- TableRowProps: { interactive?: boolean; }
- TableCaptionProps: { srOnly?: boolean; }

## tabs.tsx
- exports: tabsListVariants, tabsTriggerVariants, Tabs, TabsList, TabsTrigger, TabsContent
- types: TabsVariant, TabsListProps, TabsTriggerProps, TabsContentProps
- TabsListProps: { } export function TabsList({ variant, className, ...props }: TabsListProps) { const resolved = variant ?? "underline"; return ( <TabsVariantContext.Provider value={resolved}> <TabsPrimitive.List className={cn(tabsListVariants({ variant: resolved }), className)} {...props} /> </TabsVariantContext.Provider> ); }
- TabsTriggerProps: { icon?: LucideIcon; count?: number; variant?: TabsVariant; className?: string; }

## tag-input.tsx
- exports: TagInput
- types: TagInputProps
- TagInputProps: { value: string[]; onValueChange: (tags: string[]) => void; placeholder?: string; maxTags?: number; maxLength?: number; suggestions?: string[]; invalid?: boolean; disabled?: boolean; }

## textarea.tsx
- exports: Textarea
- types: TextareaProps
- TextareaProps: { autoResize?: boolean; minRows?: number; maxRows?: number; invalid?: boolean; }

## theme-select.tsx
- exports: ThemeSelect, ThemeMenuRadioGroup
- types: ThemeSelectProps, ThemeMenuRadioGroupProps
- ThemeSelectProps: { variant?: "segmented"; showResolved?: boolean; className?: string; }
- ThemeMenuRadioGroupProps: { className?: string; onValueChange?: (theme: string) => void; }

## toast.ts
- exports: toast

## toaster.tsx
- exports: Toaster

## tooltip.tsx
- exports: TooltipProvider, Tooltip
- types: TooltipProps
- TooltipProps: { content: React.ReactNode; children: React.ReactElement; side?: "top" | "right" | "bottom" | "left"; align?: "start" | "center" | "end"; delayDuration?: number; disabled?: boolean; className?: string; }

## visually-hidden.tsx
- exports: VisuallyHidden

