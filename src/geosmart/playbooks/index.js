// Maths playbooks: compact GeoGebra knowledge the model loads on demand.
//   const playbooks = require('./playbooks');   // [{ id, title, when }]
//   playbooks.load('cas')                        // the Markdown text, or null
// Every recipe in the .md files is run in the real app by tools/playbook-check.js.
'use strict';
const fs = require('fs');
const path = require('path');

const PLAYBOOKS = [
    { id: 'syntax', title: 'Command language: rules and pitfalls', when: 'Before writing GeoGebra commands you are not sure of: naming, lists, sequences, conditions, degrees, implicit multiplication, why something returns ? or has no effect.' },
    { id: 'cas', title: 'CAS: solving and symbolic algebra', when: 'Solving equations, systems or inequalities, factoring, simplifying, substituting, exact derivatives, integrals and limits, or when CAS and Algebra view disagree.' },
    { id: 'calculus', title: 'Calculus and analysis', when: 'Extrema, inflection points, asymptotes, tangents, areas between curves, volumes of revolution, arc length, Riemann sums, series and improper integrals.' },
    { id: 'geometry', title: 'Geometry: construction and proof', when: 'Constructing figures, transformations, conics, loci and envelopes, or checking or proving a geometric claim.' },
    { id: 'vectors-3d', title: 'Vectors and 3D', when: 'Vectors, lines and planes in space, intersections, distances, angles, solids, surfaces, or controlling the 3D view.' },
    { id: 'linear-algebra', title: 'Linear algebra', when: 'Matrices, determinants, inverses, rank, row reduction, eigenvalues and eigenvectors, linear systems.' },
    { id: 'probability-statistics', title: 'Probability and statistics', when: 'Distributions and cumulative probabilities, list statistics, regression (Fit commands), hypothesis tests, confidence intervals, charts, random numbers.' },
];

function load(id) {
    if (!PLAYBOOKS.some((p) => p.id === id)) return null;
    try { return fs.readFileSync(path.join(__dirname, id + '.md'), 'utf8'); } catch (e) { return null; }
}

module.exports = PLAYBOOKS;
module.exports.load = load;
