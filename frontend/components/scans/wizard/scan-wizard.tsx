"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { FormProvider, useForm, useWatch, type Path } from "react-hook-form"
import { ListChecks, Lock, Route, ScanEye, Settings2, ShieldCheck } from "lucide-react"

import { showErrors } from "@/components/forms/fields"
import { StepPanels, StepsNav, useSteps, type FormStep } from "@/components/forms/steps"
import { allMet, checksOf } from "@/components/scans/scan-checks"
import { DiscoveryStep } from "@/components/scans/wizard/discovery-step"
import { GeneralStep } from "@/components/scans/wizard/general-step"
import { PassiveStep } from "@/components/scans/wizard/passive-step"
import { ReviewStep } from "@/components/scans/wizard/review-step"
import { SafetyStep } from "@/components/scans/wizard/safety-step"
import { ScanAside } from "@/components/scans/wizard/scan-aside"
import { useSaveScan, type Goal } from "@/components/scans/wizard/use-save-scan"
import { WizardBar } from "@/components/scans/wizard/wizard-bar"
import { NO_RIGHT, useTargetRights } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useDebounced } from "@/hooks/use-debounced"
import type { Project, Scan, ScanOptions, Target } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { useScanPreview } from "@/lib/api/scans"
import { useProjectTarget } from "@/lib/api/targets"
import { SETTINGS, settingPath, type SettingSection } from "@/lib/scan-settings"
import {
  chosenSettings,
  scanSchema,
  toChoices,
  type ScanValues,
} from "@/lib/scan-values"

const fieldsOf = (...sections: SettingSection[]) =>
  SETTINGS.filter(({ section }) => sections.includes(section)).map(
    (setting) => `settings.${settingPath(setting)}` as Path<ScanValues>,
  )

const EXPLORATION: Path<ScanValues>[] = [
  "settings.traditionalSpider.enabled",
  ...fieldsOf("traditionalSpider", "clientSpider"),
]
const ANALYSIS = fieldsOf("passiveScan")

/** The step that shows the checks in full. */
const SAFETY = 3

/** The API calls `customization` what the form calls `settings`. */
const RENAMED = Object.fromEntries(
  [...EXPLORATION, ...ANALYSIS].map((field) => [
    field.replace("settings.", "customization."),
    field,
  ]),
)

/** A new scan, or a draft to finish: five steps, and what they add up to. */
export function ScanWizard({
  options,
  start,
  draft,
}: {
  options: ScanOptions
  start: ScanValues
  draft?: Scan
}) {
  const form = useForm<ScanValues>({
    resolver: zodResolver(scanSchema(options)),
    defaultValues: start,
  })
  const { values, project, target, preview, obstacle } = useChosen(
    form.control,
    options,
  )
  const checks = checksOf({ project, target, preview })
  const save = useSaveScan(draft, options)

  const steps: FormStep<ScanValues>[] = [
    {
      title: "General",
      icon: Settings2,
      question: "What do you want to scan?",
      fields: ["project", "target", "type", "name"],
      content: (
        <GeneralStep
          options={options}
          project={project}
          target={target}
          locked={!!draft}
        />
      ),
    },
    {
      title: "Discovery",
      icon: Route,
      question: "How should ZAP find the pages?",
      fields: EXPLORATION,
      content: <DiscoveryStep options={options} />,
    },
    {
      title: "Passive analysis",
      icon: ScanEye,
      question: "What should ZAP look for in the answers?",
      fields: ANALYSIS,
      content: <PassiveStep options={options} />,
    },
    {
      title: "Scope & safety",
      icon: ShieldCheck,
      question: "Where may this scan go?",
      fields: [],
      content: (
        <SafetyStep
          project={project}
          target={target}
          checks={checks}
          withBrowser={chosenSettings(values, options).clientSpider.enabled}
        />
      ),
    },
    {
      title: "Review",
      icon: ListChecks,
      question: "Is this the scan you want?",
      fields: ["authorised"],
      content: <ReviewStep options={options} preview={preview} checks={checks} />,
    },
  ]
  const position = useSteps(form, steps, true)
  const { step, isLast, goTo, goToMistake, move } = position

  const submit = (goal: Goal) =>
    form.handleSubmit(async (values) => {
      if (goal !== "draft" && !values.authorised) {
        form.setError("authorised", { message: "Confirm this to go on." })
        return goToMistake()
      }
      try {
        await save(values, goal)
      } catch (error) {
        showErrors(error, form.setError, ["name", "type"], RENAMED)
        goToMistake()
      }
    }, goToMistake)()

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          // Enter goes on. It never starts a scan.
          if (!isLast) void move(step + 1)
        }}
      >
        <StepsNav steps={steps} step={step} onMove={(next) => void move(next)} />
        {obstacle ? (
          <Alert className="border-orange-500/30 bg-orange-500/10">
            <Lock />
            <AlertTitle>{obstacle}</AlertTitle>
            <AlertDescription>
              {draft
                ? "Take it out of the archives to finish this draft."
                : "Choose another target to go on."}
            </AlertDescription>
          </Alert>
        ) : null}
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <StepPanels steps={steps} position={position} />
          <ScanAside options={options} checks={step === SAFETY ? undefined : checks} />
        </div>
        <WizardBar
          isFirst={step === 0}
          isLast={isLast}
          canRun={allMet(checks)}
          canSave={!obstacle}
          onBack={() => goTo(step - 1)}
          onSave={(goal) => void submit(goal)}
        />
      </form>
    </FormProvider>
  )
}

/** What is chosen so far, and what the API says of it. */
function useChosen(
  control: ReturnType<typeof useForm<ScanValues>>["control"],
  options: ScanOptions,
) {
  const values = useWatch({ control }) as ScanValues
  const projectId = values.project?.id ?? ""
  const targetId = values.target?.id ?? ""
  const project = useProject(projectId, !!projectId)
  const target = useProjectTarget(
    { projectId, id: targetId },
    !!projectId && !!targetId,
  )
  const obstacle = useObstacle(project.data, target.data)

  // As text, so that a value typed back to what it was asks for nothing.
  const valid = scanSchema(options).safeParse(values).success
  const wanted = useDebounced(valid ? JSON.stringify(toChoices(values, options)) : "")
  const preview = useScanPreview(
    wanted && target.data && !obstacle ? { projectId, targetId } : undefined,
    JSON.parse(wanted || "{}") as ReturnType<typeof toChoices>,
  )
  return { values, project: project.data, target: target.data, preview, obstacle }
}

/** Why nothing can be saved on this target, whatever the settings. */
function useObstacle(project: Project | undefined, target: Target | undefined) {
  const { canEdit } = useTargetRights(project ?? NO_RIGHT)
  if (project?.status === "ARCHIVED") return "This project is archived"
  if (target?.status === "ARCHIVED") return "This target is archived"
  if (project && !canEdit) return "You can read this project, not scan it"
  return null
}
