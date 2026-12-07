import { handleHealth } from "../../../server/analyze-handler";

export const dynamic = "force-dynamic";

export function GET() {
  return handleHealth(Boolean(process.env.XAI_API_KEY));
}
