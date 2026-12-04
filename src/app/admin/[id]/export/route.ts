import type { NextRequest } from "next/server"

import { requireAdmin } from "@/lib/auth"
import { getLang } from "@/lib/i18n/server"
import { responseToMarkdown } from "@/lib/questionnaire/export-markdown"
import { signedFileUrls } from "@/lib/questionnaire/file-urls"
import { EXPORT_URL_TTL_SECONDS } from "@/lib/questionnaire/uploads"
import { createClient } from "@/lib/supabase/server"
import type { ResponseWithProfile } from "@/lib/supabase/types"

/** Downloads one response as a Markdown file, ready to paste into Claude. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/admin/[id]/export">) {
  const { id } = await ctx.params
  await requireAdmin()
  const lang = await getLang()
  const supabase = await createClient()

  const { data: row, error } = await supabase
    .from("responses")
    .select("*")
    .eq("id", id)
    .maybeSingle()

  if (error) return new Response(error.message, { status: 500 })
  if (!row) return new Response("Not found", { status: 404 })

  const { data: profileRow } = await supabase
    .from("profiles")
    .select("id, email, full_name, company")
    .eq("id", row.user_id)
    .maybeSingle()

  const response: ResponseWithProfile = { ...row, profiles: profileRow ?? null }
  const markdown = responseToMarkdown(
    response,
    lang,
    await signedFileUrls(response.answers, EXPORT_URL_TTL_SECONDS)
  )

  const name =
    (profileRow?.company || profileRow?.full_name || profileRow?.email || id)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "response"

  return new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}-questionnaire.md"`,
      "Cache-Control": "no-store",
    },
  })
}
