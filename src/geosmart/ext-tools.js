// Extension tools: schemas for tools that run in the page (src/renderer/geosmart-ext.js).
// read tools never change the construction; edit tools are only offered when the
// user allows edits. `prompt` is appended to the system prompt.
'use strict';

const str = (description, extra) => Object.assign({ type: 'string', description }, extra || {});
const num = (description, extra) => Object.assign({ type: 'number', description }, extra || {});
const int = (description, extra) => Object.assign({ type: 'integer', description }, extra || {});
const bool = (description) => ({ type: 'boolean', description });
const list = (description, extra) => Object.assign({ type: 'array', items: { type: 'string' }, description }, extra || {});
const tool = (name, description, properties, required) => ({ name, description, input_schema: { type: 'object', properties: properties || {}, required: required || [], additionalProperties: false } });

const TYPES = 'point, line, segment, ray, vector, circle, ellipse, hyperbola, parabola, function, numeric (numbers and sliders), angle, boolean, list, text, polygon, triangle, quadrilateral, locus, curvecartesian, implicitpoly, button, textfield, image, point3d, plane, sphere';

const read = [
    tool('find_objects',
        'Search the construction and page through it. Use instead of get_construction when there are many objects or you want a subset: by type, name pattern, visibility, free or dependent, defined or undefined, everything built on one object, or a text search in definitions and captions. With no filters it returns the first page plus by_type counts (a quick map of a big file). Returns { total, matched, objects, next_offset }; pass next_offset as offset for the next page.',
        {
            types: list(`Object types to keep, exact GeoGebra type names: ${TYPES}. "slider" and "number" mean numeric.`, { maxItems: 20 }),
            name: str('Name pattern with * (any characters) and ? (one character), case sensitive. Examples: "A*", "poly?", "*_1".'),
            visible: bool('true: only objects shown in the Graphics view; false: only hidden ones.'),
            free: bool('true: only free (independent) objects, the ones the user can drag or edit; false: only dependent ones.'),
            defined: bool('false finds broken objects (undefined value), for example an intersection that does not exist.'),
            depends_on: str('Keep only objects built directly or indirectly from this object.'),
            text: str('Case-insensitive search in name, value, definition and caption. Example: "Midpoint".'),
            detail: str('"names" (just names, up to 200 a page), "brief" (default: name, type, value, def, hidden, undefined) or "full" (adds colour, layer, caption, free, fixed, parents, number of children).', { enum: ['names', 'brief', 'full'] }),
            offset: int('Skip this many matches (default 0).', { minimum: 0 }),
            limit: int('Page size, 1 to 200 (default 50, or 200 for detail "names").', { minimum: 1, maximum: 200 }),
        }),
    tool('dependency_graph',
        'How objects depend on each other. With "name": its parents (what it is built from) and children (what changes or breaks if it changes), by depth. Call this before deleting or redefining anything that other objects may use, and to explain how a construction was made. Without "name": an overview (free objects, longest chain, the most depended-on objects).',
        {
            name: str('Object to inspect. Omit for the overview.'),
            direction: str('"parents", "children" or "both" (default).', { enum: ['parents', 'children', 'both'] }),
            depth: int('How many levels to follow, 1 to 12 (default 3).', { minimum: 1, maximum: 12 }),
            limit: int('Maximum objects per list, 1 to 200 (default 80).', { minimum: 1, maximum: 200 }),
        }),
    tool('checkpoint',
        'Named snapshots of the whole file, kept in memory. action "save" before a risky or multi-step change; "diff" lists what was added, removed and changed (definition, value or style) since a checkpoint; "list"; "delete". The checkpoint "@turn_start" is saved automatically at the start of every turn, so diff with no name shows everything you changed this turn: use it to verify your own work. Restore with restore_checkpoint.',
        {
            action: str('save, list, diff or delete.', { enum: ['save', 'list', 'diff', 'delete'] }),
            name: str('Checkpoint name (letters, digits, spaces, dots, dashes; max 40). Required for save and delete. For diff it defaults to "@turn_start".'),
            against: str('For diff: a second checkpoint to compare with. Default "current" (the live construction).'),
        }, ['action']),
    tool('evaluate',
        'Use GeoGebra as a calculator without leaving anything behind: each expression is run as an Input-bar command on scratch objects that are deleted before the call returns. Use it for numeric answers and geometric measurements on the live construction: Distance(A, l), Area(poly1), Angle(A, B, C), Intersect(c, d), Root(f), Extremum(f, 0, 5), Integral(f, 0, 2), Length(curve), Tangent(A, c), IsInRegion(P, poly1), Determinant({{1,2},{3,4}}), Invert(M), Sum(Sequence(1/k^2, k, 1, 1000)), Mean(list), Binomial(10, 0.3, 4, true), LocusEquation(Q, P), f(2.5), x(A) + y(B). Numbers come back with 13 significant figures (the user\'s rounding does not apply). You may name scratch results ("r = Root(f)") and use them in later expressions of the same call; names of existing objects cannot be reused. Read-only: Set..., Delete, Zoom and other scripting commands are refused. For symbolic algebra use cas_batch instead.',
        { expressions: list('1 to 25 GeoGebra commands or expressions, English command names.', { minItems: 1, maxItems: 25 }) },
        ['expressions']),
    tool('cas_batch',
        'Run several CAS (Giac) steps in one call and get the exact result and a decimal approximation for each. Use for multi-step symbolic work: solve, substitute, differentiate, integrate, limits, series, factor, simplify, matrices (Eigenvalues, Invert, ReducedRowEchelonForm), sums and products, number theory. "$1", "$2" ... inside an expression insert the exact result of that earlier step, so a derivation can be chained and checked: ["Derivative(x^3*sin(x), x)", "Solve($1 = 0, x)", "Substitute($1, x, pi/2)"]. Syntax: Solve(eq, x), Solve({eq1, eq2}, {x, y}), NSolve, Solutions, Derivative(f, x, n), Integral(f, x), Integral(f, x, a, b), Limit(f, x, a), TaylorPolynomial(f, x, a, n), Sum(f, k, a, b), Factor, Expand, Simplify, PartialFractions, SolveODE(y\'=x*y, (0,1)). Functions of the construction can be used by name (f(x)). Nothing is added to the CAS view or the construction.',
        {
            expressions: list('1 to 30 CAS inputs, run in order.', { minItems: 1, maxItems: 30 }),
            numeric: bool('Also give a decimal approximation of each exact result (default true).'),
            digits: int('Significant digits for the approximations, 2 to 60 (default 15).', { minimum: 2, maximum: 60 }),
        }, ['expressions']),
    tool('sample_function',
        'Evaluate a function at many x values in one call (a value table). Use it to check a claim numerically, compare two expressions point by point, see behaviour near a singularity, or get data for a plot description. Give xmin, xmax and points for an even grid, or xs for chosen x values. For a function of two variables also give ymin and ymax: the result is a grid z[j][i]. Returns x and y arrays plus the smallest and largest sample and where the sign changes. Undefined points come back as null.',
        {
            function: str('Name of an existing function (f) or an expression in x, or in x and y for a grid: "sin(x)/x", "f(x) - g(x)", "x^2 - y^2".'),
            xmin: num('Left end of the grid.'),
            xmax: num('Right end of the grid.'),
            points: int('Number of samples from xmin to xmax, 2 to 400 (default 41); for a two-variable grid 2 to 30 per axis (default 11).', { minimum: 2, maximum: 400 }),
            xs: { type: 'array', items: { type: 'number' }, description: 'Explicit x values (1 to 400) instead of xmin, xmax, points.', maxItems: 400 },
            ymin: num('Two-variable grid: lower y.'),
            ymax: num('Two-variable grid: upper y.'),
            ypoints: int('Two-variable grid: samples along y, 2 to 30 (default: same as points).', { minimum: 2, maximum: 30 }),
        }, ['function']),
    tool('analyze_function',
        'One call for a full curve discussion of a function of x: symbolic first and second derivative, roots, extrema classified as minimum or maximum, inflection points, asymptotes, y-intercept, limits at plus and minus infinity, the integral over the interval and the sampled range. Polynomials get all real roots and extrema; other functions are searched numerically inside [xmin, xmax] only (the result says which). Nothing is drawn: to mark points use build with Root, Extremum, InflectionPoint.',
        {
            function: str('Name of an existing function (f) or an expression in x such as "x*exp(-x^2)".'),
            xmin: num('Left end of the search interval (default: left edge of the visible Graphics window).'),
            xmax: num('Right end of the search interval (default: right edge of the visible window).'),
        }, ['function']),
    tool('prove',
        'Automated theorem proving on the live geometric construction (GeoGebra\'s Prove and ProveDetails, a symbolic prover). For each statement you get: holds_now (numeric check of the current drawing), proof ("proved": true for every position of the free points; "not_generally_true"; "undecided"), and fails_only_if (degenerate cases such as coinciding points). Use it to tell a real theorem from a coincidence of the drawing before you claim something always holds. Statements must be about objects built by geometric construction steps (Midpoint, Line, PerpendicularLine, Circle, Intersect ...), not about numbers typed in.',
        { statements: list('1 to 8 boolean expressions: AreParallel(a, b), ArePerpendicular(a, b), AreCollinear(A, B, C), AreConcyclic(A, B, C, D), AreConcurrent(a, b, c), AreCongruent(s, t), AreEqual(P, Q), A == B, Segment(A, M) == Segment(M, B), a == 2*b.', { minItems: 1, maxItems: 8 }) },
        ['statements']),
    tool('fit_data',
        'Regression on data points: fits several model families at once and reports each formula (full precision), R squared and the sum of squared errors, plus mean x, mean y and the correlation coefficient. Data comes from exactly one of: points (inline pairs), list (name of a list of points in the construction) or range (two spreadsheet columns, x then y). Models: linear, poly2 ... poly6, exp, log, pow, sin, logistic, growth. Nothing is drawn; each fit names the GeoGebra command to create it with build.',
        {
            points: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: 'Inline data: [[x, y], ...], 2 to 500 pairs.', maxItems: 500 },
            list: str('Name of an existing list of points.'),
            range: str('Two spreadsheet columns, for example "A1:B12" (rows without two numbers are skipped).'),
            models: list('Models to fit (default linear, poly2, exp, log, pow).', { maxItems: 8 }),
        }),
    tool('solve_ode',
        'Solve a first-order initial value problem y\' = f(x, y), y(x0) = y0 numerically with GeoGebra and return a table of points, the end value, and the exact solution when the CAS finds one. Use it to answer "what is y at x = ..." and to check an analytic solution. The result includes the command to draw the solution curve with build. For systems or higher order use evaluate with NSolveODE.',
        {
            derivative: str('Right-hand side f(x, y), for example "-x*y" or "sin(x) - y".'),
            x0: num('Start x.'),
            y0: num('Value of y at x0.'),
            x_end: num('Where to stop (may be smaller than x0 to go backwards).'),
            step: num('Integration step (default: 1/200 of the interval).'),
            rows: int('Rows in the returned table, 2 to 120 (default 21).', { minimum: 2, maximum: 120 }),
            exact: bool('Also ask the CAS for a closed form (default true).'),
        }, ['derivative', 'x0', 'y0', 'x_end']),
    tool('read_cells',
        'Read the spreadsheet as a table. Without range it returns the used range. Cells come back as numbers, strings, true/false or null (empty), row by row; with formulas: true you also get the definition of every computed cell. At most 800 cells per call: page with smaller ranges.',
        {
            range: str('For example "A1:D20" or "B2". Omit for the whole used range.'),
            formulas: bool('Also return the formula of each dependent cell (default false).'),
        }),
    tool('read_cas',
        'Read the rows of the CAS view (what the user typed and what GeoGebra answered), paged. Use it when the user asks about their CAS work. For your own calculations use cas_batch, which needs no CAS view.',
        {
            offset: int('Rows to skip (default 0).', { minimum: 0 }),
            limit: int('Rows to return, 1 to 100 (default 40).', { minimum: 1, maximum: 100 }),
        }),
    tool('view_state',
        'What the app looks like right now, in one call: which views are open (graphics, algebra, spreadsheet, cas, graphics2, graphics3d, construction_protocol, probability), the visible window and pixel size of Graphics 1 and 2, the active tool, rounding, whether an animation runs, CAS rows, the spreadsheet\'s used range, the user\'s selection, and how far the construction protocol is stepped. Call it before working with views other than Graphics 1.'),
    tool('construction_protocol',
        'The construction protocol as a table: every construction step in order with the objects it made and how. Paged. Use it to explain or replay how something was built; protocol_step shows the construction up to a step.',
        {
            offset: int('Steps to skip (default 0).', { minimum: 0 }),
            limit: int('Steps to return, 1 to 150 (default 60).', { minimum: 1, maximum: 150 }),
        }),
    tool('export_view',
        'A sharper or closer picture than look. view "graphics" (default) can zoom on given objects or on a region for this picture only, without moving the user\'s view: use it to check a tangency, an intersection, a label or small details. "graphics2" and "3d" export those views whole (they must be open). "app" is every open GeoGebra view exactly as drawn, including Spreadsheet and CAS, without the AI panel. One image per call.',
        {
            view: str('graphics (default), graphics2, 3d or app.', { enum: ['graphics', 'graphics2', '3d', 'app'] }),
            objects: list('Graphics 1 only: zoom so these objects fill the picture (1 to 20 names). Lines and graphs are framed by the part inside the current window.', { maxItems: 20 }),
            region: { type: 'object', description: 'Graphics 1 only: exact window to draw, in graph coordinates.', properties: { xmin: { type: 'number' }, xmax: { type: 'number' }, ymin: { type: 'number' }, ymax: { type: 'number' } }, required: ['xmin', 'xmax', 'ymin', 'ymax'], additionalProperties: false },
            padding: num('Margin around "objects" as a fraction of their size, 0 to 5 (default 0.25).', { minimum: 0, maximum: 5 }),
            scale: num('Pixel density, 0.5 to 4 (default 2). Zoomed pictures are drawn at least as sharp as needed for about 1400 px.', { minimum: 0.5, maximum: 4 }),
        }),
    tool('filmstrip',
        'See how the construction changes with a slider: sets a free number to several values, draws Graphics 1 for each, and returns one picture with the frames side by side, each labelled with the value. The slider is put back afterwards. Use it to check dynamic behaviour (a locus, a tangent that should follow a point, a family of curves) without running an animation.',
        {
            object: str('Name of a slider or free number.'),
            values: { type: 'array', items: { type: 'number' }, description: '2 to 8 values to show. Or use from, to, frames.', maxItems: 8 },
            from: num('First value (with "to").'),
            to: num('Last value.'),
            frames: int('Number of evenly spaced frames from "from" to "to", 2 to 8 (default 4).', { minimum: 2, maximum: 8 }),
            scale: num('Size of each frame relative to the view, 0.2 to 2 (default fits about 500 px a frame).', { minimum: 0.2, maximum: 2 }),
        }, ['object']),
    tool('highlight',
        'Point at objects on the canvas while you explain: a glowing outline along each curve, line or polygon, a ring on each point and a frame around texts and controls in Graphics 1, with an optional short note beside them. It follows the objects when they move, fades after "seconds", is replaced by the next highlight call, and is not part of the construction (nothing to undo). Use it whenever your reply refers to a specific object the user has to find ("this tangent", "the angle at B"). clear: true removes it at once.',
        {
            objects: list('1 to 8 object names to point at.', { maxItems: 8 }),
            note: str('Short note shown beside the first object, at most 90 characters, in the user\'s language.'),
            seconds: num('How long it stays, 1 to 120 (default 12).', { minimum: 1, maximum: 120 }),
            clear: bool('true with no objects: remove all highlights now.'),
        }),
    tool('wait_for_user',
        'Interactive tutoring: show a short instruction on the canvas and wait until the user does something there, then get what they did. First say in your reply what you want them to try, then call this. until: "create" (they make a new object, optionally of a given type), "move" (they drag the named point or slider; you get from and to), "select" or "click" (they pick an object, optionally the named one), "delete", "condition" (a boolean GeoGebra expression becomes true, for example "Distance(A, B) == 5" or "AreParallel(a, b)"), or "any" (any change). The user can press Skip; the call also ends after timeout_s or when the user stops the AI. Returns { happened, ..., events }. If happened is false do not wait again: ask in your reply.',
        {
            message: str('What to do, shown on the canvas in the user\'s language, at most 140 characters. Example: "Drag point A until the triangle is right-angled".'),
            until: str('create, move, select, click, delete, condition or any.', { enum: ['create', 'move', 'select', 'click', 'delete', 'condition', 'any'] }),
            object: str('The object to move, select, click or delete (required for "move").'),
            type: str('For "create" and "select": only count objects of this GeoGebra type, for example "point", "line", "circle", "polygon".'),
            condition: str('For "condition": a boolean GeoGebra expression checked after each user change.'),
            timeout_s: num('Seconds to wait, 3 to 240 (default 90).', { minimum: 3, maximum: 240 }),
        }, ['message', 'until']),
    tool('user_activity',
        'What the user has been doing by hand: the objects selected right now, the active tool, the net changes since your last turn ended (added, deleted, changed), and a time-ordered log of their actions (added, deleted, changed with from and to, renamed, selected, clicked, tool chosen, undo, redo). Your own edits are not in the log. Call it when the user says "this", "what I just made", "the point I moved", or when you should react to their work rather than a description of it.',
        { limit: int('Most recent events to return, 1 to 100 (default 40).', { minimum: 1, maximum: 100 }) }),
];

const edit = [
    tool('build',
        'The reliable way to construct: runs Input-bar commands in order as one batch and, by default, undoes the whole batch if any command fails, so a half-built figure never stays on the canvas. Each command returns the objects it created (name, type, value), what it redefined or removed, a warning when a result is undefined, and on failure GeoGebra\'s real error message with the command\'s syntax. on_error: "rollback" (default: all or nothing), "stop" (keep what worked before the failure) or "continue" (run everything, like run_commands). dry_run: true checks that every command is accepted and then removes everything again. Prefer build to run_commands for anything with more than two or three steps; name your objects (A = (1, 2), c = Circle(A, 3)) so later commands and tools can refer to them.',
        {
            commands: list('1 to 80 commands, English command names, in dependency order.', { minItems: 1, maxItems: 80 }),
            on_error: str('rollback (default), stop or continue.', { enum: ['rollback', 'stop', 'continue'] }),
            dry_run: bool('Validate only: run, report, then undo everything (default false).'),
        }, ['commands']),
    tool('restore_checkpoint',
        'Put the whole file back exactly as it was at a checkpoint saved with the checkpoint tool (or "@turn_start": the state when this turn began). Everything done since is dropped, including the user\'s own changes after that point, so use it for your own failed attempts, not to tidy up.',
        { name: str('Checkpoint name, or "@turn_start".') }, ['name']),
    tool('set_properties',
        'Style many objects in one call and set properties style_object does not have. Choose the objects by names and/or by match (for example every point, or everything built on A), then give the properties to change. Extra properties: layer (0 to 9, higher is drawn on top), label_mode (name, name_value, value, caption, caption_value), point_style, trace, auxiliary, selectable, show_if (condition to show the object, a boolean expression such as "a > 2" or the name of a checkbox; "" removes it) and dynamic_color (three expressions for red, green, blue in 0 to 1 that recolour the object as values change; [] removes it).',
        {
            names: list('Object names to change (up to 300).', { maxItems: 300 }),
            match: { type: 'object', description: 'Or select by filter, same meaning as in find_objects.', properties: { types: { type: 'array', items: { type: 'string' } }, name: { type: 'string' }, visible: { type: 'boolean' }, free: { type: 'boolean' }, depends_on: { type: 'string' } }, additionalProperties: false },
            props: {
                type: 'object', description: 'Properties to set; leave out what should stay as it is.',
                properties: {
                    color: { type: 'string', description: 'Hex colour like "#E53935".' },
                    opacity: { type: 'number', description: 'Fill opacity 0 to 1.' },
                    thickness: { type: 'integer', description: 'Line thickness 1 to 13.' },
                    line_style: { type: 'integer', description: '0 full, 1 dashed long, 2 dashed short, 3 dotted, 4 dash-dot.' },
                    point_size: { type: 'integer', description: '1 to 9.' },
                    point_style: { type: 'integer', description: '0 dot, 1 cross, 2 circle, 3 plus, 4 filled diamond, 5 empty diamond, 6 to 9 triangles, 10 no outline.' },
                    visible: { type: 'boolean' },
                    label_visible: { type: 'boolean' },
                    label_mode: { type: 'string', enum: ['name', 'name_value', 'value', 'caption', 'caption_value'] },
                    caption: { type: 'string', description: 'Caption text; $...$ for LaTeX; %v inserts the value, %n the name.' },
                    layer: { type: 'integer', description: '0 to 9.' },
                    fixed: { type: 'boolean' },
                    selectable: { type: 'boolean' },
                    trace: { type: 'boolean' },
                    auxiliary: { type: 'boolean', description: 'Auxiliary objects are hidden from the Algebra view by default.' },
                    show_if: { type: 'string', description: 'Boolean expression; empty string removes the condition.' },
                    dynamic_color: { type: 'array', items: { type: 'string' }, description: '[red, green, blue] expressions in 0 to 1, or [].' },
                },
                additionalProperties: false,
            },
        }, ['props']),
    tool('add_control',
        'Add an interactive control to Graphics 1 in one step, with its caption, position and script: a slider (min, max, step, value), a checkbox that shows or hides the objects in "shows", a button that runs "script" when clicked, an input_box linked to an object the user can retype, or a dropdown of text options. x and y place it in pixels from the top left corner of Graphics 1 (it then stays put when the view moves). script is GeoGebra script, one command per line (SetValue(a, 0), StartAnimation(a, true), ZoomIn(-5, -5, 5, 5)); for a button it runs on click, for the others whenever the value changes.',
        {
            kind: str('slider, checkbox, button, input_box or dropdown.', { enum: ['slider', 'checkbox', 'button', 'input_box', 'dropdown'] }),
            name: str('Name for the new object (must not exist yet). Omit to let GeoGebra choose.'),
            caption: str('Text shown on or beside the control.'),
            min: num('Slider: smallest value (default -5).'),
            max: num('Slider: largest value (default 5).'),
            step: num('Slider: increment (default 1/100 of the range).'),
            value: num('Slider: starting value. Checkbox: 1 ticked, 0 unticked. Dropdown: selected position (1 is the first).'),
            linked: str('Input box: name of the object it edits (a number, point, function, text).'),
            shows: list('Checkbox: objects it shows when ticked and hides when unticked.', { maxItems: 40 }),
            options: list('Dropdown: the choices, 1 to 60 texts.', { maxItems: 60 }),
            script: str('GeoGebra script, one command per line.'),
            x: num('Pixels from the left edge of Graphics 1.'),
            y: num('Pixels from the top edge of Graphics 1.'),
        }, ['kind']),
    tool('place_text',
        'Put a text or formula on the canvas, well placed. latex: true renders the text as LaTeX (write \\frac{a}{b}, x^{2}, \\sqrt{x}; no $ signs). dynamic: true means "text" is a GeoGebra text expression that updates by itself, for example "Area = " + Area(poly1) or LaTeX(f). Position with exactly one of: corner (pinned to a corner of Graphics 1, stays there when the user pans or zooms: best for titles, results and legends), near (next to an object; follows a point), at (graph coordinates). Default is the top left of the visible window. Optional size, bold, colour and background colour.',
        {
            text: str('The text, or a GeoGebra text expression when dynamic is true. Line breaks allowed.'),
            latex: bool('Render as LaTeX (default false).'),
            dynamic: bool('Treat "text" as a GeoGebra expression (default false).'),
            name: str('Name for the text object (must not exist yet).'),
            corner: str('top_left, top_right, bottom_left or bottom_right.', { enum: ['top_left', 'top_right', 'bottom_left', 'bottom_right'] }),
            near: str('Name of an object to place the text beside.'),
            at: { type: 'object', description: 'Graph coordinates of the text\'s lower left corner.', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false },
            size: str('small, normal (default), large or huge.', { enum: ['small', 'normal', 'large', 'huge'] }),
            bold: bool('Bold (plain text only).'),
            color: str('Text colour, hex like "#1A237E".'),
            background: str('Background colour, hex like "#FFF8E1".'),
        }, ['text']),
    tool('set_script',
        'Attach, replace or remove a script on an object, and get back the scripts it now has. on "click" runs when the user clicks the object; on "update" runs whenever its value changes. language "ggbscript" (default) is GeoGebra commands, one per line; "javascript" may call ggbApplet methods. An empty script removes that script. Use it to make constructions interactive: click a point to reset, a slider that drives several values, a button built with add_control.',
        {
            name: str('Object to script.'),
            on: str('click or update.', { enum: ['click', 'update'] }),
            language: str('ggbscript (default) or javascript.', { enum: ['ggbscript', 'javascript'] }),
            script: str('The script text; "" removes the script.'),
        }, ['name', 'on', 'script']),
    tool('animate',
        'Start, stop or check animation. action "start" with objects: turns animation on for those sliders (or points on paths), optionally with a speed and mode, and starts playing. "stop" with objects removes them from the animation; "stop" alone pauses everything. "status" lists what is animating and whether it is running. To see several positions at once without playing, use filmstrip.',
        {
            action: str('start, stop or status.', { enum: ['start', 'stop', 'status'] }),
            objects: list('Sliders or points on paths.', { maxItems: 20 }),
            speed: num('Animation speed, 0.01 to 100 (1 is normal).', { minimum: 0.01, maximum: 100 }),
            mode: str('oscillating (back and forth), increasing, decreasing or once.', { enum: ['oscillating', 'increasing', 'decreasing', 'once'] }),
        }, ['action']),
    tool('write_cells',
        'Fill a block of the spreadsheet from a table in one call. rows is an array of rows; each value is a number, a text, true/false, a formula as a string starting with "=" (for example "=A1^2", "=Sum(A1:A10)", "=Mean(B1:B8)"), or null to skip the cell. Returns how many cells were written and the errors per cell. At most 1000 cells per call. The spreadsheet view does not open by itself: ggb_api setPerspective("GS") shows it.',
        {
            start: str('Top left cell of the block, for example "A1".'),
            rows: { type: 'array', items: { type: 'array', items: {} }, description: 'Rows of values, at most 200 rows of 50 columns.', maxItems: 200 },
            clear: bool('true: null and "" delete the existing cell instead of skipping it (default false).'),
        }, ['start', 'rows']),
    tool('protocol_step',
        'Step through the construction protocol to replay how a figure is built: shows only the first k steps. step is a number from 0 (nothing) to the number of steps, or "first", "last", "next", "previous". While an earlier step is showing, later objects are hidden and cannot be used by commands, so always finish with step "last". Not covered by undo (it changes what is shown, not the file).',
        { step: str('A step number as text ("3"), or first, last, next, previous.') }, ['step']),
];

const prompt = `Extended tools (GeoSmart 3). They make you faster and more reliable than raw commands; prefer them when they fit.

Build reliably:
- build runs a batch atomically: if one command fails, everything from that call is undone and you get GeoGebra's real error with the correct syntax. Fix and resend the whole batch. Use dry_run to test commands you are unsure about.
- In a large or unfamiliar file use find_objects (filters, paging) instead of get_construction, and dependency_graph before deleting or redefining anything.
- checkpoint diff (no name) shows exactly what you changed this turn: call it to verify your work. Save a checkpoint before a risky rebuild; restore_checkpoint undoes it.

Do the mathematics with the tools, never in your head:
- cas_batch for exact symbolic work in several chained steps ($1 refers to step 1). evaluate for numbers and measurements on the live construction, with nothing left behind. analyze_function for a full curve discussion in one call. sample_function for value tables and numeric checks. solve_ode, fit_data and prove for differential equations, regression and geometric theorems.
- Check every important result a second, independent way (exact with cas_batch, then numeric with evaluate or sample_function) before you state it.
- "Always true" claims about a figure need prove. holds_now alone is only the current drawing.
- Heavy topics all run through build, evaluate and cas_batch with ordinary commands: matrices ({{1,2},{3,4}}, Invert, Determinant, Eigenvalues in CAS), sequences and series (Sequence, Sum, Product, TaylorPolynomial), statistics (Mean, SD, Median, Q1, Q3, Normal, Binomial, TTest), loci (Locus, LocusEquation, Envelope), 3D (open the view with setPerspective "AGT", then Sphere, Plane, Surface), complex numbers (3 + 4ί), vectors.

See what you made:
- look for a quick check. export_view with objects or region zooms in for one picture without moving the user's view. filmstrip shows several slider positions in one picture. view_state tells you which views are open.

Work with the user, not just for them:
- user_activity tells you what the user selected, built, moved or deleted since your last turn. Use it when they say "this" or "what I just did".
- highlight points at the objects you are talking about. Use it when explaining a figure.
- wait_for_user lets you ask the user to drag, click or build something and react to what they do. Good for teaching: ask, wait, then respond to their attempt. One wait at a time, and tell them what to do in your reply first.
- For interactive figures use add_control (slider, checkbox, button, input box, dropdown), set_script, set_properties (show_if, dynamic_color, layers) and place_text (corner-pinned results and legends, LaTeX).`;

module.exports = { read, edit, prompt };
