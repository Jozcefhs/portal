// Each minimum includes its boundary and extends up to the next higher minimum.
export const MAX_SCORE_COMMENT_RANGES = 30;

export function suggestedScoreRanges() {
  return [
    [70, 'You have shown a strong understanding of your subjects. Keep challenging yourself with new work.', 'An excellent overall result. Keep building on this achievement.'],
    [60, 'You have made good progress. Revisit the topics you find difficult to strengthen your understanding.', 'A good overall result. Consistent study will help you progress further.'],
    [50, 'You have a sound foundation. Regular practice will help you apply what you have learned.', 'A satisfactory overall result. Focused revision can help you improve.'],
    [45, 'You are developing your understanding. Practise one difficult topic at a time and ask for help when needed.', 'Further practice is needed. Work with your teachers on the areas that need attention.'],
    [40, 'Some key ideas need more practice. Review your classwork regularly with your teacher.', 'Your result shows areas that need support. Follow the revision plan agreed with your teachers.'],
    [0, 'Start with the core topics and work through short practice tasks with your teacher.', 'Additional support is needed. Work with your teachers to set and review achievable learning goals.']
  ].map(([MinimumPercentage, TeacherRemark, PrincipalRemark]) => ({ MinimumPercentage, TeacherRemark, PrincipalRemark }));
}

export function validatedScoreRanges(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_SCORE_COMMENT_RANGES) {
    throw new RangeError(`Enter between 1 and ${MAX_SCORE_COMMENT_RANGES} score ranges.`);
  }
  const seen = new Set();
  const result = rows.map((row, index) => {
    const raw = row?.MinimumPercentage;
    const minimum = Number(raw);
    if (!['number', 'string'].includes(typeof raw) || String(raw).trim() === '' || !Number.isFinite(minimum)
      || minimum < 0 || minimum > 100 || Number(minimum.toFixed(2)) !== minimum) {
      throw new RangeError(`Range ${index + 1} needs a minimum from 0 to 100 with up to two decimal places.`);
    }
    if (seen.has(minimum)) throw new RangeError(`The minimum ${minimum}% appears more than once.`);
    seen.add(minimum);
    const range = { MinimumPercentage: minimum };
    for (const [field, role] of [['TeacherRemark', 'Form Teacher'], ['PrincipalRemark', 'Head Teacher / Principal']]) {
      const text = typeof row[field] === 'string' ? row[field].trim() : '';
      if (!text || text.length > 1000 || /[{}]/.test(text.replaceAll('{average}', ''))) {
        throw new RangeError(`For the ${minimum}% range, enter a ${role} comment of 1 to 1,000 characters. The available placeholder is {average}.`);
      }
      range[field] = text;
    }
    return range;
  });
  if (!seen.has(0)) throw new RangeError('Include a range starting at 0% so every pupil’s average is covered.');
  return result.sort((a, b) => b.MinimumPercentage - a.MinimumPercentage);
}

export function scoreRangeForAverage(ranges, average) {
  if (average == null || String(average).trim() === '' || !Number.isFinite(Number(average)) || average < 0 || average > 100) return null;
  // Preview rows may be in a different order while the administrator edits their boundaries.
  let match = null;
  for (const range of ranges || []) {
    if (Number(range.MinimumPercentage) <= Number(average) && (!match || Number(range.MinimumPercentage) > Number(match.MinimumPercentage))) match = range;
  }
  return match;
}

export function renderScoreRangeComment(template, average) {
  return template.replaceAll('{average}', String(average));
}
