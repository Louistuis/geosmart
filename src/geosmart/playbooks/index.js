// Maths playbooks: compact GeoGebra knowledge the model loads on demand.
//   const playbooks = require('./playbooks');   // [{ id, title, when }]
//   playbooks.load('cas')                        // the Markdown text, or null
// Every recipe in the .md files is run in the real app by tools/playbook-check.js.
'use strict';
const fs = require('fs');
const path = require('path');

const PLAYBOOKS = [
    { id: 'syntax', title: 'Command language: rules and pitfalls', when: 'Before writing GeoGebra commands you are not sure of: naming (and names GeoGebra takes itself), lists, sequences, conditions, degrees, implicit multiplication, why something returns ? or has no effect.' },
    { id: 'cas', title: 'CAS: solving and symbolic algebra', when: 'Solving equations, systems or inequalities, factoring, simplifying, substituting, exact derivatives, integrals and limits, or when a cas answer looks odd (e, unevaluated commands, constants).' },
    { id: 'calculus', title: 'Calculus and analysis', when: 'Extrema, inflection points, asymptotes, tangents, areas between curves, volumes of revolution, arc length, Riemann sums, series and improper integrals.' },
    { id: 'geometry', title: 'Geometry: construction and proof', when: 'Constructing figures, triangle centres, transformations, conics, loci, or checking or proving a geometric claim with Prove.' },
    { id: 'vectors-3d', title: 'Vectors and 3D', when: 'Vectors, lines and planes in space, intersections, distances, angles, solids, surfaces, or controlling the 3D view.' },
    { id: 'linear-algebra', title: 'Linear algebra', when: 'Matrices, determinants, inverses, rank, row reduction, eigenvalues and eigenvectors, linear systems.' },
    { id: 'probability-statistics', title: 'Probability and statistics', when: 'Distributions and cumulative probabilities, list statistics, regression (Fit commands), hypothesis tests, confidence intervals, charts, random numbers.' },
    { id: 'functions-modelling', title: 'Functions and modelling', when: 'Piecewise functions, parameters and sliders, implicit, parametric and polar curves, fitting a model to data, solving model equations.' },
    { id: 'odes', title: 'Differential equations', when: 'Solving y\' = ... exactly or numerically, initial values, slope fields, growth and logistic models.' },
    { id: 'scripting', title: 'Scripting and interactivity', when: 'Sliders, animation, checkboxes, buttons, input boxes, conditional visibility, dynamic colours, live text, SetValue/SetColor and other scripting commands.' },
    { id: 'presentation', title: 'Presentation: a clear picture', when: 'Before finishing a drawing: framing the view, colours, line styles, labels, captions, rounding, hiding helpers.' },
    { id: 'norway', title: 'Norwegian R1, R2, S1, S2', when: 'The student writes Norwegian or mentions R1, R2, S1, S2, eksamen, del 2 or CAS tasks: Norwegian command names and terms, and exam task types mapped to the right GeoGebra approach.' },
];

function load(id) {
    if (!PLAYBOOKS.some((p) => p.id === id)) return null;
    try { return fs.readFileSync(path.join(__dirname, id + '.md'), 'utf8'); } catch (e) { return null; }
}

module.exports = PLAYBOOKS;
module.exports.load = load;
