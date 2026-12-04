import { t, ui, type Lang } from "@/lib/i18n"
import { labelForValue } from "@/lib/questionnaire/choices"
import { SECTIONS, type Question } from "@/lib/questionnaire/questions"
import { EXPORT_URL_TTL_DAYS } from "@/lib/questionnaire/uploads"
import { isBlank, isOptedOut, isVisible } from "@/lib/questionnaire/validation"
import type { FileUrls } from "@/components/questionnaire/answer-summary"
import type {
  AnswerMap,
  AnswerValue,
  RepeaterRow,
  ResponseWithProfile,
} from "@/lib/supabase/types"

/**
 * One response as a Markdown document: the same answers the admin page shows,
 * in plain text, so it can be handed to Claude (or anyone) as-is.
 */
export function responseToMarkdown(
  response: ResponseWithProfile,
  lang: Lang,
  fileUrls: FileUrls = {}
): string {
  const { answers, profiles } = response
  const title =
    profiles?.company || profiles?.full_name || profiles?.email || response.id

  const meta = [
    ["Client", profiles?.full_name],
    ["Company", profiles?.company],
    ["Email", profiles?.email],
    ["Status", response.status],
    ["Submitted at", response.submitted_at],
    ["Last updated", response.updated_at],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]))

  const lines: string[] = [
    `# Onboarding questionnaire — ${title}`,
    "",
    ...meta.map(([label, value]) => `- **${label}:** ${value}`),
  ]

  for (const section of SECTIONS) {
    const questions = section.questions.filter((q) => isVisible(q, answers))
    if (questions.length === 0) continue

    lines.push("", `## ${t(section.title, lang)}`)
    for (const question of questions) {
      lines.push(
        "",
        `### ${t(question.label, lang)}`,
        "",
        formatAnswer(question, answers, lang, fileUrls[question.id])
      )
    }
  }

  return lines.join("\n") + "\n"
}

function formatAnswer(
  question: Question,
  answers: AnswerMap,
  lang: Lang,
  fileUrl?: string
): string {
  const value: AnswerValue = answers[question.id] ?? null
  const notAnswered = `_${ui("notAnswered", lang)}_`

  if (isOptedOut(question, answers)) return `_${t(question.optOut!.label, lang)}_`

  if (question.type === "toggle" || question.type === "consent") {
    if (typeof value !== "boolean") return notAnswered
    return value ? ui("yes", lang) : ui("no", lang)
  }

  if (isBlank(value)) return notAnswered

  const labelFor = (v: string) => labelForValue(question, v, answers, lang)

  switch (question.type) {
    case "color":
      return (Array.isArray(value) ? (value as string[]) : [])
        .map((c) => `\`${c.toUpperCase()}\``)
        .join(", ")

    case "file": {
      if (typeof value !== "object" || value === null || !("kind" in value)) {
        return notAnswered
      }
      if (value.kind === "link") return value.url
      return fileUrl
        ? `[${value.name}](${fileUrl}) (uploaded file; this download link expires ${EXPORT_URL_TTL_DAYS} days after the export)`
        : `${value.name} (uploaded file)`
    }

    case "repeater": {
      const rows = (Array.isArray(value) ? (value as RepeaterRow[]) : []).filter(
        (row) => Object.values(row).some((v) => v && v.trim() !== "")
      )
      if (rows.length === 0) return `_${ui("none", lang)}_`

      return rows
        .map((row, i) => {
          const cells = (question.fields ?? [])
            .filter((field) => row[field.id]?.trim())
            .map(
              (field) =>
                `   - ${t(field.label, lang)}: ${labelForValue(field, row[field.id], answers, lang)}`
            )
          return [`${i + 1}.`, ...cells].join("\n")
        })
        .join("\n")
    }

    case "checkbox":
      return (Array.isArray(value) ? (value as string[]) : [])
        .map((v) => `- ${labelFor(v)}`)
        .join("\n")

    default:
      if ((question.choices || question.choicesFrom) && typeof value === "string") {
        return labelFor(value)
      }
      return String(value)
  }
}
