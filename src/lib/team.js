// Single source of truth for the team roster used by assignee / "logged by"
// dropdowns. Previously this array was copy-pasted into seven components, so
// a staffing change meant seven edits and one of them always got missed.
export const TEAM = ["Aron", "Daniel"];

// Dropdowns used to default to TEAM[0], so everyone saw the same name
// pre-selected and had to find their own. Default to the signed-in user when
// they're on the roster.
export function defaultAuthor(currentUser) {
  const first = (currentUser?.name || "").trim().split(/\s+/)[0];
  return first && TEAM.includes(first) ? first : TEAM[0];
}
