/** The member a window was opened for: `...#/reports/x?memberNo=123` gives "123". Empty when there is none. */
export const memberFromWindow = (href: string = window.location.href): string => /[?&]memberNo=(\d{1,18})(?:&|#|$)/.exec(href)?.[1] ?? '';
