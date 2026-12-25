"use client"

import * as React from "react"
import { Plus, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { ExcludedParameter, ScanParameterLocation } from "@/lib/api/models"
import { LOCATION_VALUES, LOCATIONS, MAX_EXCLUDED_PARAMETERS } from "@/lib/scan-attack"

const NAME_MAX = 100

/** The parameters that no attack may touch, by their exact name. */
export function ExcludedParameters({
  value,
  onChange,
}: {
  value: readonly ExcludedParameter[]
  /** Undefined: only to read. */
  onChange?: (value: ExcludedParameter[]) => void
}) {
  const [name, setName] = React.useState("")
  const [location, setLocation] = React.useState<ScanParameterLocation>("ANY")
  const wanted = name.trim()
  const known = value.some(
    (other) => other.name === wanted && other.location === location,
  )
  const allowed =
    !!wanted &&
    !known &&
    !wanted.includes("\\E") &&
    value.length < MAX_EXCLUDED_PARAMETERS

  const add = () => {
    if (!allowed) return
    onChange?.([...value, { name: wanted, location }])
    setName("")
  }

  return (
    <div className="flex flex-col gap-3">
      {onChange ? (
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label="Name of a parameter to leave alone"
            placeholder="csrf_token"
            className="h-8 min-w-40 flex-1 font-mono sm:max-w-64"
            maxLength={NAME_MAX}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return
              // Enter would send the form.
              event.preventDefault()
              add()
            }}
          />
          <Select
            value={location}
            onValueChange={(next) => setLocation(next as ScanParameterLocation)}
          >
            <SelectTrigger aria-label="Where this parameter is" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {LOCATION_VALUES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {LOCATIONS[value]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" disabled={!allowed} onClick={add}>
            <Plus data-icon="inline-start" /> Add
          </Button>
        </div>
      ) : null}
      {value.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Every parameter may be attacked.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Parameters left alone">
          {value.map((parameter) => (
            <li key={`${parameter.location} ${parameter.name}`}>
              <Badge variant="secondary" className="h-6 max-w-64 gap-1.5">
                <span className="truncate font-mono">{parameter.name}</span>
                <span className="font-normal text-muted-foreground">
                  {LOCATIONS[parameter.location]}
                </span>
                {onChange ? (
                  <button
                    type="button"
                    aria-label={`Attack ${parameter.name} again`}
                    onClick={() =>
                      onChange(value.filter((other) => other !== parameter))
                    }
                    className="relative rounded-full outline-none after:absolute after:-inset-1.5 hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/30"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                ) : null}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
