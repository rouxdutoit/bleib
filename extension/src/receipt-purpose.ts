// A receipt's purpose repeats details after each task. Activity shows each task once alongside the detail pills.
export function purposeTasks(purpose = '') {
  return [...new Set(purpose.split(' · ').map(part => part.split(' → ')[0]!.trim()).filter(Boolean))];
}
