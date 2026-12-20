import type { ResearchResult } from '@/types'

// Older reports predate aim extraction. Leave them as they were.
export function aimSections(result: ResearchResult) {
  if (result.mode !== 'insights' || (result.purpose === undefined && result.objectives === undefined)) {
    return []
  }

  const missing = 'No explicit statement found in the selected passages.'
  return [
    { title: 'Main purpose', text: result.purpose || missing },
    {
      title: 'Specific objectives',
      text: result.objectives?.length
        ? result.objectives.map((item, i) => `${i + 1}. ${item}`).join('\n')
        : missing,
    },
  ]
}
