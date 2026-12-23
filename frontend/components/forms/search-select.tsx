"use client"

import * as React from "react"
import { Check, ChevronsUpDown, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useDebounced } from "@/hooks/use-debounced"
import { errorMessage } from "@/lib/api/errors"
import type { GlobalRole, ProjectStatus } from "@/lib/api/models"
import { useProjects } from "@/lib/api/projects"
import { useUsers } from "@/lib/api/users"
import { useSession } from "@/lib/auth/session"
import { cn } from "@/lib/utils"

/** The label travels with the id: a chosen option may leave the results. */
export interface Option {
  id: string
  label: string
  hint?: string
}

interface PickerProps {
  value: Option | null
  onChange: (value: Option | null) => void
  id?: string
  onBlur?: () => void
  placeholder: string
  clearable?: boolean
  "aria-label"?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

/** Chooses one resource among many, which the API searches. */
function SearchSelect({
  value,
  onChange,
  placeholder,
  clearable,
  useOptions,
  onBlur,
  ...field
}: PickerProps & {
  useOptions: (
    search: string | undefined,
    enabled: boolean,
  ) => { options?: Option[]; error: unknown }
}) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const settled = useDebounced(search.trim())
  const { options, error } = useOptions(settled || undefined, open)

  return (
    <div className="flex items-center gap-2">
      {/* Modal, or the list could not scroll inside a dialog. */}
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            {...field}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            onBlur={onBlur}
            className={cn(
              "h-10 min-w-0 flex-1 justify-between font-normal",
              !value && "text-muted-foreground",
            )}
          >
            <span className="truncate">{value?.label ?? placeholder}</span>
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-(--radix-popover-trigger-width) min-w-64 p-0"
        >
          <Command shouldFilter={false}>
            <CommandInput
              value={search}
              onValueChange={setSearch}
              placeholder="Search…"
            />
            <CommandList>
              <CommandEmpty>
                {error ? errorMessage(error) : options ? "No match." : "Loading…"}
              </CommandEmpty>
              <CommandGroup>
                {options?.map((option) => (
                  <CommandItem
                    key={option.id}
                    value={option.id}
                    onSelect={() => {
                      onChange(option)
                      setOpen(false)
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.hint ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {option.hint}
                        </span>
                      ) : null}
                    </span>
                    {option.id === value?.id ? <Check className="size-4" /> : null}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {clearable && value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${value.label}`}
          onClick={() => onChange(null)}
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  )
}

const CLOSED: ProjectStatus = "ARCHIVED"

/** Others also see the summary of internal projects, which they cannot open. */
function useProjectOptions(search: string | undefined, enabled: boolean) {
  const opensAll = useSession().can("project:manage")
  const { data, error } = useProjects(
    { search, limit: 20, sortBy: "name", sortOrder: "asc" },
    enabled,
  )
  const options = data?.data
    .filter(
      ({ status, isOwner, memberRole }) =>
        status !== CLOSED && (opensAll || isOwner || memberRole !== null),
    )
    .map(({ id, name, slug }) => ({ id, label: name, hint: slug }))
  return { options, error }
}

export const ProjectPicker = (props: PickerProps) => (
  <SearchSelect {...props} useOptions={useProjectOptions} />
)

const OWNERS: GlobalRole[] = ["ADMIN", "PENTESTER"]

function useOwnerOptions(search: string | undefined, enabled: boolean) {
  const { data, error } = useUsers(
    { search, status: "ACTIVE", limit: 20, sortBy: "name", sortOrder: "asc" },
    enabled,
  )
  const options = data?.data
    .filter(({ role }) => OWNERS.includes(role))
    .map(({ id, name, email }) => ({ id, label: name, hint: email }))
  return { options, error }
}

/** Who can own a project: an active administrator or pentester. */
export const OwnerPicker = (props: PickerProps) => (
  <SearchSelect {...props} useOptions={useOwnerOptions} />
)
