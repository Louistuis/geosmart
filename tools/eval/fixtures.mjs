// Canned constructions for the object tasks, used two ways:
//  - run.mjs --selftest builds every variant in the hidden app and runs the task's page check:
//    each `good` variant must pass, each `wrong` variant must fail. This tests the checks themselves.
//  - mock-eval.mjs replays good[0] (or wrong[0] for a planted wrong answer) as the model's run_commands call.
// Commands are GeoGebra input-bar commands, as a model would send them.
export const FIXTURES = {
  'geo-circumcircle-construct': {
    good: [
      ['A=(0,0)', 'B=(4,0)', 'C=(1,3)', 't1=Polygon(A,B,C)', 'c=Circle(A,B,C)'],
      ['(x-2)^2+(y-1)^2=5'],
      ['A=(0,0)', 'B=(4,0)', 'C=(1,3)', 'M=Intersect(PerpendicularBisector(A,B),PerpendicularBisector(A,C))', 'c=Circle(M,A)'],
    ],
    wrong: [
      ['A=(0,0)', 'B=(4,0)', 'C=(1,3)', 'c=Circle(Centroid(Polygon(A,B,C)),A)'],
      ['A=(0,0)', 'B=(4,0)', 'C=(1,3)', 'c=Circle(A,B,C)', 'SetVisibleInView(c,1,false)', 'SetVisibleInView(c,2,false)', 'SetVisibleInView(c,-1,false)'],
    ],
  },
  'construct-tangent': {
    good: [
      ['f(x)=x^2', 't(x)=2x-1'],
      ['f(x)=x^2', 't=Tangent(1,f)'],
      ['f(x)=x^2', 'y=2x-1'],
      ['f(x)=x^2', 'A=(1,f(1))', 't=Tangent(A,f)'],
    ],
    wrong: [
      ['f(x)=x^2', 't(x)=2x+1'],
      ['f(x)=x^2', 't=Tangent(2,f)'],
      ['f(x)=x^2', 'g(x)=2x^2-1'],
    ],
  },
  'con-incircle': {
    good: [
      ['A=(0,0)', 'B=(14,0)', 'C=(5,12)', 'Polygon(A,B,C)', 'I=Incircle(A,B,C)'],
      ['A=(0,0)', 'B=(14,0)', 'C=(5,12)', 'M=Intersect(AngleBisector(B,A,C),AngleBisector(A,B,C))', 'c=Circle(M,Distance(M,Line(A,B)))'],
    ],
    wrong: [
      ['A=(0,0)', 'B=(14,0)', 'C=(5,12)', 'c=Circle(A,B,C)'],
      ['A=(0,0)', 'B=(14,0)', 'C=(5,12)', 'c=Circle(Centroid(Polygon(A,B,C)),4)'],
    ],
  },
  'con-perp-bisector': {
    good: [
      ['A=(-1,2)', 'B=(5,-2)', 's=Segment(A,B)', 'm=PerpendicularBisector(A,B)'],
      ['3x-2y=6'],
      ['m(x)=1.5x-3'],
    ],
    wrong: [
      ['A=(-1,2)', 'B=(5,-2)', 'm=PerpendicularLine(A,Line(A,B))'],
      ['A=(-1,2)', 'B=(5,-2)', 'm=Line(A,B)'],
    ],
  },
  'con-locus-ratio': {
    good: [
      ['c=Circle((0,0),3)', 'A=(4,1)', 'P=Point(c)', 'M=A+(P-A)/3', 'loc=Locus(M,P)'],
      ['c=Circle((0,0),3)', 'A=(4,1)', 'P=Point(c)', 'M=Dilate(P,1/3,A)', 'k=Circle((8/3,2/3),1)'],
      ['c=Circle((0,0),3)', 'A=(4,1)', 'P=Point(c)', 'M=A+(P-A)/3', 'eq=LocusEquation(M,P)'],
    ],
    wrong: [
      ['c=Circle((0,0),3)', 'A=(4,1)', 'P=Point(c)', 'M=(A+P)/2', 'loc=Locus(M,P)'],
      ['c=Circle((0,0),3)', 'A=(4,1)', 'P=Point(c)', 'M=A+(P-A)/3', 'loc=Locus(M,P)', 'SetVisibleInView(loc,1,false)', 'SetVisibleInView(loc,2,false)', 'SetVisibleInView(loc,-1,false)'],
    ],
  },
  'con-plane-3pts': {
    good: [
      ['P=(1,0,2)', 'Q=(0,3,1)', 'R=(2,1,0)', 'p=Plane(P,Q,R)'],
      ['p: 5x+3y+4z=13'],
    ],
    wrong: [
      ['P=(1,0,2)', 'Q=(0,3,1)', 'R=(2,1,1)', 'p=Plane(P,Q,R)'],
      ['P=(1,0,2)', 'Q=(0,3,1)', 'R=(2,1,0)', 't=Polygon(P,Q,R)'],
    ],
  },
  'con-slider-family': {
    good: [
      ['k=Slider(-5,5,0.1)', 'g: (k+1)x+(2k-1)y=3k+4', 'P=(11/3,-1/3)'],
      ['k=Slider(-5,5,1)', 'g: (k+1)x+(2k-1)y=3k+4', 'h: (0+1)x+(0-1)y=4', 'j: (1+1)x+(2-1)y=7', 'P=Intersect(h,j)'],
    ],
    wrong: [
      ['k=Slider(-5,5,0.1)', 'g: (k+1)x+(2k+1)y=3k+4', 'P=(11/3,-1/3)'],
      ['k=Slider(-5,5,0.1)', 'g: (k+1)x+(2k-1)y=3k+4', 'P=(3,1)'],
      ['g: 2x+y=7', 'P=(11/3,-1/3)'],
    ],
  },
  'con-tangents-ext': {
    good: [
      ['c: x^2+y^2=9', 'P=(5,0)', 'Tangent(P,c)'],
      ['c: x^2+y^2=9', 't1: 3x+4y=15', 't2: 3x-4y=15'],
    ],
    wrong: [
      ['c: x^2+y^2=9', 'P=(5,0)', 't1=Tangent((9/5,12/5),c)'],
      ['c: x^2+y^2=9', 't1: 3x+4y=15', 't2: 4x-3y=15'],
    ],
  },
  'con-circumcircle-en': {
    good: [
      ['P=(-2,1)', 'Q=(4,3)', 'R=(1,-5)', 'Polygon(P,Q,R)', 'c=Circle(P,Q,R)'],
      ['O=(27/14,-11/14)', 'c=Circle(O,(-2,1))'],
    ],
    wrong: [
      ['P=(-2,1)', 'Q=(4,3)', 'R=(1,-5)', 'c=Incircle(P,Q,R)'],
      ['P=(-2,1)', 'Q=(4,3)', 'R=(1,-5)', 'c=Circle((2,-1),P)'],
    ],
  },
};
