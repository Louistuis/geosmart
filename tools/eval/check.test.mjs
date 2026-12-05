// Unit tests for check.mjs. Run: node tools/eval/check.test.mjs
import { check } from './check.mjs';

const T = (type, answer, extra = {}) => ({ id: 't', answer, check: { type, ...extra } });
const cases = [
  // exact rationals
  [T('exact', '3/7'), 'So the probability is $\\boxed{\\frac{3}{7}}$.', true],
  [T('exact', '3/7'), '**Svar:** $P = \\dfrac{3}{7} \\approx 0{,}43$', true],
  [T('exact', '3/7'), 'P = 0.4286', false],
  [T('exact', '3/7'), 'Answer: 6/14', true],
  [T('exact', '1/2'), 'Answer: 0.5', true],
  [T('exact', '-5/2'), '$x = -\\frac{5}{2}$', true],
  [T('exact', '-5/2'), '$x = −2{,}5$', true],
  [T('exact', '1234567'), 'The result is\n\n**1 234 567**', true],
  [T('exact', '1234567'), 'Answer: 1234568', false],
  [T('exact', '123456789012345678901234567890'), '\\boxed{123456789012345678901234567890}', true],
  [T('exact', '123456789012345678901234567890'), '\\boxed{123456789012345678901234567891}', false],
  [T('exact', '2'), 'Thus $2+3 = 5$', false],
  [T('exact', '12'), 'Svar: 12 cm', true],
  [T('exact', '5/36'), 'Answer: $\\frac{10}{72}$.', true],
  // closed forms
  [T('closed', '2*sqrt(3)'), '$\\boxed{2\\sqrt{3}}$', true],
  [T('closed', '2*sqrt(3)'), '$\\boxed{\\sqrt{12}}$', true],
  [T('closed', '2*sqrt(3)'), 'Answer: 3.4641016151', false],
  [T('closed', 'pi/4'), 'The integral equals $\\frac{\\pi}{4}$', true],
  [T('closed', 'pi^2/6'), 'Svar: $\\dfrac{\\pi^{2}}{6}$', true],
  [T('closed', 'pi^2/6'), 'Svar: $\\dfrac{\\pi^{3}}{6}$', false],
  [T('closed', '3*ln(2)'), 'Answer: $\\ln 8$', true],
  [T('closed', 'sqrt(2)/2'), 'Answer: $\\frac{1}{\\sqrt 2}$', true],
  [T('closed', '2^(1/3)'), '$\\sqrt[3]{2}$', true],
  // numeric high precision
  [T('numeric', '3.14159265358979323846264338327950288', { digits: 30 }), 'π ≈ 3.141592653589793238462643383279', true],
  [T('numeric', '3.14159265358979323846264338327950288', { digits: 30 }), 'π ≈ 3.141592653589793238462643383', false],
  [T('numeric', '3.14159265358979323846264338327950288', { digits: 30 }), 'π ≈ 3.141592653589793238462643383200', false],
  [T('numeric', '0.000123456789', { digits: 9 }), 'Answer: 1.23456789e-4', true],
  [T('numeric', '1.41421356237', { digits: 10 }), 'Answer: $\\sqrt{2}$', true],
  [T('numeric', '1.41421356237', { digits: 10 }), 'Answer: 1.414', false],
  [T('numeric', '2.5', { digits: 4 }), 'Svar: 2,500', true],
  // sets and tuples
  [T('set', ['-3', '2']), 'The solutions are $x_1 = 2$ and $x_2 = -3$.', true],
  [T('set', ['-3', '2']), '$x \\in \\{2, -3\\}$', true],
  [T('set', ['-3', '2']), '$x = 2$', false],
  [T('set', ['1-sqrt(2)', '1+sqrt(2)'], { kind: 'closed' }), 'Svar: $x=1+\\sqrt{2}$ eller $x = 1-\\sqrt{2}$', true],
  [T('tuple', ['2', '-1', '3']), 'Answer: $\\vec{v} = (2, -1, 3)$', true],
  [T('tuple', ['2', '-1', '3']), 'Answer: $(2, 3, -1)$', false],
  [T('tuple', ['1', '2', '3', '4']), '$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$', true],
  [T('tuple', ['1/2', '3/2']), 'Centre: $\\left(\\frac{1}{2}, \\frac{3}{2}\\right)$', true],
  // expressions
  [T('expr', '3*x^2*cos(x^3)'), "$f'(x) = 3x^{2}\\cos\\left(x^{3}\\right)$", true],
  [T('expr', '3*x^2*cos(x^3)'), "$f'(x) = 3x^{2}\\sin\\left(x^{3}\\right)$", false],
  [T('expr', 'x*ln(x)-x', { upToConstant: true }), '$\\int \\ln x\\,dx = x\\ln x - x + C$', true],
  [T('expr', '(x+1)^2'), 'Answer: $x^2 + 2x + 1$', true],
  [T('expr', 'e^(2*x)'), 'Svar: $y(x) = e^{2x}$', true],
  // shapes the level 4 and 5 tasks produce
  [T('closed', 'pi^2/12-ln(2)^2/2'), 'Svar: $\\dfrac{\\pi^2}{12} - \\dfrac{\\ln^2 2}{2}$', true],
  [T('closed', 'pi^2/12-ln(2)^2/2'), '$\\boxed{\\frac{\\pi^{2}}{12}-\\frac{(\\ln 2)^{2}}{2}}$', true],
  [T('closed', 'pi^2/12-ln(2)^2/2'), '$\\boxed{\\frac{\\pi^{2}}{12}-\\frac{\\ln 2}{2}}$', false],
  [T('closed', 'pi*ln(2)/8'), 'The integral equals $\\frac{\\pi \\ln 2}{8}$.', true],
  [T('closed', 'sqrt(3)*pi/9'), 'Answer: $\\frac{\\pi}{3\\sqrt{3}}$', true],
  [T('closed', '(10-2*sqrt(2))/sqrt(5)'), 'Answer: $2\\sqrt{5} - \\frac{2\\sqrt{10}}{5}$', true],
  [T('closed', '9*sqrt(5)'), 'Arealet er $9\\sqrt5$.', true],
  [T('closed', '9*sqrt(5)'), 'Arealet er $20{,}12$.', false],
  [T('exact', '3772055737069207/609359740010496'), 'Answer: $E = \\frac{3772055737069207}{609359740010496} \\approx 6.19$', true],
  [T('exact', '3772055737069207/609359740010496'), 'Answer: $E \\approx 6.1902$', false],
  [T('numeric', '24591257751.9999998222132414695', { digits: 25 }), '$e^{\\pi\\sqrt{58}} \\approx 24\\,591\\,257\\,751.99999982221324$', true],
  [T('numeric', '24591257751.9999998222132414695', { digits: 25 }), '$e^{\\pi\\sqrt{58}} \\approx 24591257752.000000$', false],
  [T('set', ['-5', '1']), 'M is singular exactly when $x = 1$ or $x = -5$.', true],
  [T('tuple', ['-2', '1']), 'Answer: $(a_1, a_2) = (-2, 1)$', true],
  [T('tuple', ['-2', '1']), 'Answer: $(1, -2)$', false],
  [T('set', ['-sqrt(2)/2', 'sqrt(2)/2'], { kind: 'closed' }), 'Svar: $k = \\pm\\frac{1}{\\sqrt{2}}$', true],
  [T('set', ['1-sqrt(2)', '1+sqrt(2)'], { kind: 'closed' }), 'So $x = 1 \\pm \\sqrt{2}$.', true],
  [T('set', ['-3', '2']), 'Answer: $x = -\\frac{1}{2} \\pm \\frac{5}{2}$', true],
  [T('closed', 'sqrt(2)'), 'Answer: $\\pm\\sqrt{2}$', false],
  [T('expr', 'sin(x)^2'), "Svar: $\\sin^{2}(x)$", true],
  [T('expr', 'sin(x)^2'), "Svar: $\\sin^2 x$", true],
  [T('set', ['-sqrt(2)/2', 'sqrt(2)/2'], { kind: 'closed' }), 'Svar: $k = -\\frac{\\sqrt 2}{2}$ eller $k = \\frac{\\sqrt 2}{2}$', true],
  // object checks come from the page
  [T('object', null), 'Done.', false],
];

let failed = 0;
for (const [task, text, want] of cases) {
  const r = check(task, text);
  if (r.pass !== want) {
    failed++;
    console.log(`FAIL ${task.check.type} ${JSON.stringify(task.answer)} <- ${JSON.stringify(text)} got=${JSON.stringify(r.got)} ${r.detail ?? ''}`);
  }
}
const pageOk = check(T('object', null), 'Done.', { pageResult: true }).pass;
if (!pageOk) { failed++; console.log('FAIL object with pageResult true'); }
console.log(`${cases.length + 1 - failed}/${cases.length + 1} passed`);
process.exit(failed ? 1 : 0);
