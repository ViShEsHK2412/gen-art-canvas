# Design system index

Every primitive in `src/design-system/components/`. outtrue's `index-in-sync` fails when a file is missing here or a line points at a file that is gone. Specs live in `DESIGN.md` §6. Import each primitive from its own file, never through a barrel.

- Button: runs an action; also IconButton. `@/design-system/components/button`
- CodeEditor: CodeMirror 6, themed, Ctrl+Enter runs, read-only for locked layers. `@/design-system/components/code-editor`
- Dialog: native dialog with showModal, required title. `@/design-system/components/dialog`
- DriverMark: the keyframe diamond before an animatable parameter. `@/design-system/components/driver-mark`
- Feedback: Status, Badge, Progress, Spinner, Message, EmptyState, Kbd. `@/design-system/components/feedback`
- Fields: Field (a visible label over a control that names itself), Switch, TextField, TextArea. `@/design-system/components/fields`
- ColorField: swatch and hex input; the swatch opens a picker (saturation, hue, alpha, OKLCH text, optional palette slot). `@/design-system/components/color-field`
- GradientBar: gradient stops on a painted bar; click adds, drag off removes, chosen stop edited below. `@/design-system/components/gradient-bar`
- XYPad: a 2D point dragged on a square pad (Shift locks an axis), with X and Y fields. `@/design-system/components/xy-pad`
- AngleDial: an angle set by dragging around a centre (Shift snaps to 15°, wheel ±1°), with a field. `@/design-system/components/angle-dial`
- Graph: GraphCanvas (xyflow with the system's look and defaults), GraphPort and GraphProvider, for node editors. `@/design-system/components/graph`
- Icon: a Lucide icon from the sprite, named by job. `@/design-system/components/icon`
- InlineField: edits a name in place (layer rename, project name). `@/design-system/components/inline-field`
- Menu: Base UI menu (items with icon, shortcut and hint; checkbox, radio, groups, submenus), and ContextMenu (the same items, opened by right-click or Shift+F10 over an area). `@/design-system/components/menu`
- List: single-select listbox (or tree, for rows that nest and fold) and ListRow. `@/design-system/components/list`
- NumberField: scrubbable number with letter handle; endless drag (pointer lock), Shift x10, Alt x0.1, typed maths. `@/design-system/components/number-field`
- VecField: two or three NumberFields for a point or vector. `@/design-system/components/vec-field`
- Popover: Base UI popover, raised panel opened from a trigger; grows from it on pointer open. `@/design-system/components/popover`
- PortalContainer: where menus, popovers and tooltips mount (Present mode supplies its fullscreen element). `@/design-system/components/portal-container`
- Panel: docked panel with header, title, actions and body. `@/design-system/components/panel`
- ParamSlider: filled-bar parameter slider; typed maths when typing. `@/design-system/components/param-slider`
- Section: collapsible inspector section (closed bodies unmount; `remember` keeps open state per kind; `forceOpen` holds it open while a filter shows its rows), PropertyRow, and MoreRows (rows past the first five fold under "More (n)", SECTION_ROWS; `open` and a summary `note`). `@/design-system/components/section`
- Segmented: 2 to 4 always-visible choices as a radiogroup of buttons (Base UI RadioGroup). `@/design-system/components/segmented`
- Select: a native select with a required label. `@/design-system/components/select`
- Splitter: resizable seam between panels (drag, collapse, double-click reset, keyboard). `@/design-system/components/splitter`
- Tabs: APG tabs and TabPanel. `@/design-system/components/tabs`
- TimelineKey: one keyframe on a timeline track. `@/design-system/components/timeline-key`
- Tooltip: Base UI tooltip and TooltipProvider (500 ms, neighbours open at once); IconButton uses it. `@/design-system/components/tooltip`
- Toolbar: toolbar (one tab stop, arrow keys inside; `orientation="vertical"` for a tool strip), separator, spacer, and ToolButton (a tool: square toggle, solid while active, tooltip with its key). `@/design-system/components/toolbar`
