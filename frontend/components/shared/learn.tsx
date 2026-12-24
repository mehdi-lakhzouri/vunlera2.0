import { GraduationCap } from "lucide-react"

import { Panel } from "@/components/shared/panel"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

export interface Lesson {
  question: string
  answer: React.ReactNode
}

/** What one has to know to read a page, below it: closed until it is needed. */
export function Learn({
  title,
  description,
  lessons,
}: {
  title: string
  description: string
  lessons: readonly Lesson[]
}) {
  const half = Math.ceil(lessons.length / 2)
  return (
    <Panel title={title} description={description} icon={GraduationCap}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {[lessons.slice(0, half), lessons.slice(half)].map((column, index) => (
          <Accordion key={index} type="multiple">
            {column.map(({ question, answer }) => (
              <AccordionItem key={question} value={question}>
                <AccordionTrigger>{question}</AccordionTrigger>
                <AccordionContent className="leading-relaxed text-pretty text-muted-foreground">
                  {answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ))}
      </div>
    </Panel>
  )
}
