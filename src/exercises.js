// ============================================================================
//  EXERCISE LIBRARY — LA Fitness-friendly equipment.
//  region: 'upper' | 'lower'  (drives +5 / +10 lb progression)
//  pattern: movement pattern · swaps: Coach Brooke ranked lists in DRE_SWAPS
//  primary/secondary: muscle ids used by the recovery map
//  demo: verified YouTube video {id,title,channel} when available; else search link
// ============================================================================

export const MUSCLES = {
  chest: 'Chest', front_delts: 'Front delts', side_delts: 'Side delts', rear_delts: 'Rear delts',
  biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques',
  traps: 'Traps', upper_back: 'Upper back', lats: 'Lats', lower_back: 'Lower back',
  glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', adductors: 'Adductors', calves: 'Calves',
};

import { planOf } from './program.js';
import { EXTRA_EXERCISES } from './exercises-extra.js';
/** Form cues: Brooke's plan cues for plan lifts, else the library cues. */
export const cuesFor = ex => (planOf(ex.id).cues || ex.cues || []);

const E = (id, name, equipment, region, pattern, primary, secondary, cues, extra = {}) =>
  ({ id, name, equipment, region, pattern, primary, secondary, cues, ...extra });

export const EXERCISES = [
  // ---- Horizontal push
  E('bench_press', 'Barbell Bench Press', 'Barbell + flat bench', 'upper', 'h_push',
    ['chest'], ['front_delts', 'triceps'],
    ['Eyes under the bar, feet planted, slight arch.', 'Squeeze shoulder blades back and down.',
     'Grip just outside shoulder width; wrists stacked over elbows.', 'Lower to mid/lower chest, elbows ~45°.',
     'Press up and slightly back. Use a spotter or safety arms.'], { equip: 'barbell' }),
  E('smith_bench_press', 'Smith Machine Bench Press', 'Smith machine', 'upper', 'h_push',
    ['chest'], ['front_delts', 'triceps'],
    ['Set bench so bar touches lower chest.', 'Set the safety stops just above chest height.',
     'Shoulder blades pinned; controlled 2-sec lowering.', 'Press to just short of lockout.'], { equip: 'smith' }),
  E('db_bench_press', 'Dumbbell Bench Press', 'Dumbbells + flat bench', 'upper', 'h_push',
    ['chest'], ['front_delts', 'triceps'],
    ['Kick DBs up from thighs as you lie back.', 'Lower to chest level, elbows ~45°.',
     'Press up, bring DBs together without clanking.'], { perHand: true , equip: 'db' }),
  E('machine_chest_press', 'Hammer Strength / Machine Chest Press', 'Hammer Strength / chest press machine', 'upper', 'h_push',
    ['chest'], ['front_delts', 'triceps'],
    ['Seat so handles line up with mid-chest.', 'Back flat on pad, shoulders down.', 'Smooth press; control the return.'], { equip: 'machine' }),
  // ---- Incline push
  E('incline_db_press', 'Incline Dumbbell Press', 'Dumbbells + incline bench (30°)', 'upper', 'h_push',
    ['chest', 'front_delts'], ['triceps'],
    ['Bench at ~30°, not steeper.', 'Shoulder blades back; slight arch.',
     'Lower DBs to upper chest, elbows slightly tucked.', 'Press up and in over the upper chest.'], { perHand: true , equip: 'db' }),
  E('incline_smith_press', 'Incline Smith Press', 'Smith machine + incline bench', 'upper', 'h_push',
    ['chest', 'front_delts'], ['triceps'],
    ['Bench ~30°; bar path to upper chest.', 'Set safeties.', 'Control down, press up without bouncing.'], { equip: 'smith' }),
  // ---- Vertical push
  E('seated_db_shoulder_press', 'Seated DB Shoulder Press', 'Dumbbells + upright bench', 'upper', 'v_push',
    ['front_delts'], ['side_delts', 'triceps'],
    ['Back against the pad (~80–90°).', 'Start DBs at ear height, palms forward or slightly in.',
     'Press up without flaring ribs; don’t arch off the pad.', 'Lower under control to ear/chin level.'], { perHand: true , equip: 'db' }),
  E('machine_shoulder_press', 'Machine Shoulder Press', 'Shoulder press machine', 'upper', 'v_push',
    ['front_delts'], ['side_delts', 'triceps'],
    ['Handles start around shoulder/chin height.', 'Brace core, keep back on pad.', 'Press smoothly, control down.'], { equip: 'machine' }),
  E('smith_shoulder_press', 'Smith Seated Shoulder Press', 'Smith machine + upright bench', 'upper', 'v_push',
    ['front_delts'], ['side_delts', 'triceps'],
    ['Bench slightly in front of bar so it clears your face.', 'Lower to chin level.', 'Press without arching.'], { equip: 'smith' }),
  // ---- Horizontal pull
  E('chest_supported_row', 'Chest-Supported Row', 'Chest-supported row machine (or incline bench + DBs)', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['rear_delts', 'biceps'],
    ['Chest stays on the pad the whole set.', 'Start with arms long, shoulders slightly forward.',
     'Pull elbows back toward hips; squeeze shoulder blades.', 'Pause 1 sec, lower slowly.'], { equip: 'machine' }),
  E('incline_db_row', 'Incline Bench DB Row', 'Dumbbells + incline bench', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['rear_delts', 'biceps'],
    ['Lie face-down on a 30–45° bench.', 'Row DBs toward lower ribs.', 'No bouncing off the pad.'], { perHand: true , equip: 'db' }),
  E('seated_cable_row', 'Seated Cable Row', 'Cable row station', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['rear_delts', 'biceps'],
    ['Tall chest, slight knee bend.', 'Pull handle to belly button.', 'Don’t rock the torso; control the stretch.'], { equip: 'cable' }),
  E('one_arm_db_row', 'One-Arm DB Row', 'Dumbbell + flat bench', 'upper', 'h_pull',
    ['lats', 'upper_back'], ['rear_delts', 'biceps'],
    ['Hand and knee on bench, flat back.', 'Pull DB toward your hip.', 'Full stretch at bottom.'], { perHand: true , equip: 'db' }),
  // ---- Vertical pull
  E('lat_pulldown', 'Lat Pulldown', 'Lat pulldown machine', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps', 'rear_delts'],
    ['Thighs locked under pad; grip slightly wider than shoulders.', 'Lean back slightly, chest up.',
     'Drive elbows down to your sides; bar to upper chest.', 'Control up to a full stretch.'], { equip: 'machine' }),
  E('assisted_pullup', 'Pull-Up / Assisted Pull-Up', 'Pull-up bar or assisted pull-up machine', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'],
    ['Log the ASSISTANCE weight (0 = bodyweight). Less assistance = progress.', 'Full hang to chin over bar.', 'Shoulders down, no kipping.', 'Once you own 0 lb at the top of the range, ask your coach about adding weight.'], { equip: 'machine', assisted: true }),
  E('cable_pulldown_neutral', 'Neutral-Grip Cable Pulldown', 'Cable + V-handle', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'],
    ['Pull handle to upper chest.', 'Elbows drive down & back.', 'Full stretch each rep.'], { equip: 'cable' }),
  // ---- Lateral raise
  E('cable_lateral_raise', 'Cable Lateral Raise', 'Cable (low pulley) + D-handle', 'upper', 'lat_raise',
    ['side_delts'], ['traps'],
    ['Stand side-on to the low pulley; handle in far hand.', 'Slight forward lean, soft elbow.',
     'Raise out to the side to shoulder height — lead with elbow.', 'Slow 2–3 sec lowering; no shrugging.'], { isolation: true , equip: 'cable' }),
  E('db_lateral_raise', 'Dumbbell Lateral Raise', 'Dumbbells', 'upper', 'lat_raise',
    ['side_delts'], ['traps'],
    ['Slight bend in elbows.', 'Raise to shoulder height, pinkies level with thumbs.', 'Control down; no swinging.'],
    { perHand: true, isolation: true , equip: 'db' }),
  E('machine_lateral_raise', 'Machine Lateral Raise', 'Lateral raise machine', 'upper', 'lat_raise',
    ['side_delts'], [], ['Pads on outside of elbows.', 'Raise to shoulder height.', 'Pause, lower slowly.'], { isolation: true , equip: 'machine' }),
  // ---- Squat
  E('box_squat', 'Box Squat', 'Barbell + squat rack + box/bench', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors', 'lower_back'],
    ['Box/bench height so thighs are about parallel.', 'Bar on upper back, brace hard (big breath).',
     'Sit back and down under control; touch the box — don’t crash.', 'Stay tight, drive up through mid-foot.',
     'Set safety pins just below bar height at the bottom.'], { equip: 'barbell' }),
  E('smith_box_squat', 'Smith Machine Box Squat', 'Smith machine + bench', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors'],
    ['Feet slightly forward of the bar.', 'Sit to the bench lightly, then drive up.', 'Set safety stops.'], { equip: 'smith' }),
  E('hack_squat', 'Hack Squat Machine', 'Hack squat machine', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors'],
    ['Feet shoulder width, mid-platform.', 'Lower until thighs ~parallel or below.', 'Press through whole foot.'], { equip: 'machine' }),
  E('goblet_squat', 'Goblet Squat', 'Dumbbell', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors', 'abs'],
    ['Hold DB at chest, elbows down.', 'Sit between your heels, chest tall.', 'Drive up through mid-foot.'], { equip: 'db' }),
  // ---- Hinge
  E('romanian_deadlift', 'Romanian Deadlift', 'Barbell (or dumbbells)', 'lower', 'hinge',
    ['hamstrings', 'glutes'], ['lower_back', 'forearms'],
    ['Start standing, soft knees, bar against thighs.', 'Push hips BACK; bar slides down the thighs.',
     'Keep back flat; stop when hamstrings are stretched (~mid-shin).', 'Squeeze glutes to stand tall.'], { equip: 'barbell' }),
  E('db_romanian_deadlift', 'Dumbbell RDL', 'Dumbbells', 'lower', 'hinge',
    ['hamstrings', 'glutes'], ['lower_back', 'forearms'],
    ['DBs close to legs.', 'Hips back, flat back.', 'Stand by squeezing glutes.'], { perHand: true , equip: 'db' }),
  E('trap_bar_deadlift', 'Trap-Bar Deadlift', 'Trap/hex bar', 'lower', 'hinge',
    ['glutes', 'quads', 'hamstrings'], ['lower_back', 'traps', 'forearms'],
    ['Stand centered in the bar, feet hip width.', 'Hips down, chest up, grab handles; arms long.',
     'Brace, push the floor away.', 'Stand tall — don’t lean back. Lower under control.'], { equip: 'barbell' }),
  E('db_deadlift', 'Dumbbell Deadlift', 'Dumbbells', 'lower', 'hinge',
    ['glutes', 'quads', 'hamstrings'], ['lower_back', 'forearms'],
    ['DBs at your sides.', 'Hips back & down, chest up.', 'Drive up, stand tall.'], { perHand: true , equip: 'db' }),
  E('smith_deadlift', 'Smith Machine Deadlift', 'Smith machine', 'lower', 'hinge',
    ['glutes', 'hamstrings'], ['quads', 'lower_back'],
    ['Bar over mid-foot.', 'Flat back, brace.', 'Stand tall; control down.'], { equip: 'smith' }),
  E('lying_leg_curl', 'Lying Leg Curl', 'Leg curl machine', 'lower', 'ham_iso',
    ['hamstrings'], ['calves'], ['Knees line up with machine pivot.', 'Curl fully, pause.', 'Slow lowering.'], { isolation: true , equip: 'machine' }),
  // ---- Leg press / quad
  E('leg_press', 'Leg Press', 'Leg press machine', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors'],
    ['Feet shoulder width, mid-platform.', 'Lower until knees ~90° — low back stays on the pad.',
     'Press through whole foot; don’t lock knees hard.', 'Control every rep.'], { equip: 'machine' }),
  E('leg_extension', 'Leg Extension', 'Leg extension machine', 'lower', 'quad_iso',
    ['quads'], [], ['Knee aligned with pivot.', 'Extend fully, squeeze 1 sec.', 'Slow down.'], { isolation: true , equip: 'machine' }),
  // ---- Lunge
  E('split_squat', 'Split Squat (per leg)', 'Dumbbells (or Smith machine)', 'lower', 'lunge',
    ['quads', 'glutes'], ['adductors', 'hamstrings'],
    ['Long split stance; hold DBs at sides (hold a rack for balance if needed).',
     'Drop the back knee straight down toward the floor.', 'Front foot flat; drive up through front heel/mid-foot.',
     'All reps on one leg, then switch. Log reps per leg.'], { perHand: true , equip: 'db' }),
  E('bulgarian_split_squat', 'Bulgarian Split Squat', 'Dumbbells + bench', 'lower', 'lunge',
    ['quads', 'glutes'], ['adductors'],
    ['Back foot on bench.', 'Drop straight down.', 'Drive through front foot.'], { perHand: true , equip: 'db' }),
  E('smith_split_squat', 'Smith Split Squat', 'Smith machine', 'lower', 'lunge',
    ['quads', 'glutes'], ['adductors'],
    ['Bar on upper back, long stance.', 'Back knee straight down.', 'Drive up through front foot.'], { equip: 'smith' }),
  E('walking_lunge', 'DB Walking Lunge', 'Dumbbells', 'lower', 'lunge',
    ['quads', 'glutes'], ['adductors', 'hamstrings'],
    ['Long steps.', 'Back knee toward floor.', 'Stay upright.'], { perHand: true , equip: 'db' }),
  // ---- Glute
  E('hip_thrust', 'Barbell Hip Thrust', 'Barbell + bench (pad on bar)', 'lower', 'glute',
    ['glutes'], ['hamstrings'],
    ['Upper back on bench edge, bar padded over hips.', 'Feet flat, shins vertical at the top.',
     'Tuck chin, drive hips up until torso is flat.', 'Squeeze glutes 1 sec; don’t over-arch the low back.'], { equip: 'barbell' }),
  E('smith_hip_thrust', 'Smith Hip Thrust', 'Smith machine + bench', 'lower', 'glute',
    ['glutes'], ['hamstrings'], ['Bar padded over hips.', 'Drive up to flat torso.', 'Squeeze 1 sec.'], { equip: 'smith' }),
  E('glute_drive_machine', 'Hip Thrust Machine', 'Glute drive / hip thrust machine', 'lower', 'glute',
    ['glutes'], ['hamstrings'], ['Belt over hips.', 'Drive up, squeeze.', 'Control down.'], { equip: 'machine' }),
  // ---- Brooke swap additions
  E('chest_supported_tbar_row', 'Chest-Supported T-Bar Row', 'T-bar / chest-supported row', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['rear_delts', 'biceps'],
    ['Chest glued to the pad.', 'Pull elbows back toward hips.', 'Squeeze at the top; control the stretch.'], { equip: 'machine' }),
  E('machine_row', 'Hammer Strength / Machine Row', 'Hammer Strength / plate-loaded row', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['rear_delts', 'biceps'],
    ['Chest on pad, neutral grip if available.', 'Pull handles to lower ribs.', 'Don’t shrug; control the return.'], { equip: 'machine' }),
  E('landmine_press', 'Standing Landmine Press', 'Landmine / barbell in corner', 'upper', 'v_push',
    ['front_delts'], ['chest', 'triceps', 'abs'],
    ['Bar in landmine or corner; hold end at shoulder.', 'Press up and slightly forward.', 'Brace core; don’t lean back hard.'], { equip: 'barbell', perHand: true }),
  E('goblet_box_squat', 'Goblet Squat to Box', 'Dumbbell + box/bench', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors', 'abs'],
    ['Hold DB at chest.', 'Sit lightly to the box — don’t crash.', 'Drive up through mid-foot, chest tall.'], { equip: 'db' }),
  E('smith_rdl', 'Smith Romanian Deadlift', 'Smith machine', 'lower', 'hinge',
    ['hamstrings', 'glutes'], ['lower_back'],
    ['Bar against thighs, soft knees.', 'Hips back; bar slides down legs.', 'Flat back; squeeze glutes to stand.'], { equip: 'smith' }),
  E('back_extension_45', 'Loaded 45° Back Extension', '45-degree back extension + plate/DB', 'lower', 'hinge',
    ['hamstrings', 'glutes', 'lower_back'], [],
    ['Pad at hip crease.', 'Hinge down with flat back.', 'Squeeze glutes to rise; don’t hyperextend.'], { equip: 'machine' }),
  E('smith_squat', 'Smith Squat', 'Smith machine', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors'],
    ['Feet slightly forward of the bar.', 'Lower to about parallel.', 'Drive up; set safeties.'], { equip: 'smith' }),
  E('belt_squat', 'Belt Squat', 'Belt squat machine (if available)', 'lower', 'squat',
    ['quads', 'glutes'], ['adductors'],
    ['Belt snug on hips.', 'Stand tall, sit between your feet.', 'Drive up through mid-foot.'], { equip: 'machine' }),
  E('machine_pulldown', 'Machine Pulldown', 'Plate-loaded / Hammer Strength pulldown', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'],
    ['Thighs locked; chest up.', 'Pull handles to upper chest.', 'Control the stretch at the top.'], { equip: 'machine' }),
  E('single_arm_cable_pulldown', 'Single-Arm Cable Pulldown', 'Cable + D-handle (high)', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'],
    ['Pull one arm from overhead to lower ribs.', 'Elbow drives down & back.', 'Switch sides; no torso twist.'], { perHand: true, equip: 'cable' }),
  E('incline_machine_press', 'Incline Machine Press', 'Incline chest press machine', 'upper', 'h_push',
    ['chest', 'front_delts'], ['triceps'],
    ['Seat so handles meet upper chest.', 'Shoulder blades back.', 'Press smoothly; control down.'], { equip: 'machine' }),
  E('incline_bb_press', 'Incline Barbell Press', 'Barbell + incline bench (~30°)', 'upper', 'h_push',
    ['chest', 'front_delts'], ['triceps'],
    ['Bench ~30°.', 'Bar to upper chest, elbows slightly tucked.', 'Press up; use safeties or a spotter.'], { equip: 'barbell' }),
  E('leaning_db_lateral', 'Leaning Single-Arm DB Lateral', 'Dumbbell + rack support', 'upper', 'lat_raise',
    ['side_delts'], ['traps'],
    ['Hold a rack and lean away.', 'Raise the free DB to shoulder height.', 'Slow lower; no shrug.'], { perHand: true, isolation: true, equip: 'db' }),
  E('bb_deadlift_blocks', 'Barbell Deadlift from Blocks', 'Barbell + blocks/pins (above floor)', 'lower', 'hinge',
    ['glutes', 'hamstrings', 'quads'], ['lower_back', 'traps', 'forearms'],
    ['Bar starts on blocks/pins around mid-shin.', 'Hips down, chest up, brace.', 'Push floor away; stand tall; control down to blocks.'],
    { equip: 'barbell', tag: 'Likely default — many LA Fitness locations have no trap bar' }),
  E('db_reverse_lunge', 'DB Reverse Lunge', 'Dumbbells', 'lower', 'lunge',
    ['quads', 'glutes'], ['adductors', 'hamstrings'],
    ['Step back into a long lunge.', 'Front knee tracks over mid-foot.', 'Drive through front foot; alternate or finish one side.'], { perHand: true, equip: 'db' }),
  E('single_leg_db_hip_thrust', 'Single-Leg DB Hip Thrust', 'Dumbbell + bench', 'lower', 'glute',
    ['glutes'], ['hamstrings'],
    ['Upper back on bench; one foot planted.', 'DB on working hip.', 'Drive hips up; squeeze; switch legs. Start light.'], { perHand: true, equip: 'db' }),
  // ---- Extras
  E('cable_triceps_pushdown', 'Cable Triceps Pushdown', 'Cable + rope/bar', 'upper', 'arms',
    ['triceps'], [], ['Elbows pinned at sides.', 'Push down to full lockout.', 'Control up.'], { isolation: true , equip: 'cable' }),
  E('cable_curl', 'Cable Curl', 'Cable + bar', 'upper', 'arms',
    ['biceps'], ['forearms'], ['Elbows at sides.', 'Curl up, squeeze.', 'Slow down.'], { isolation: true , equip: 'cable' }),
  E('face_pull', 'Cable Face Pull', 'Cable + rope', 'upper', 'h_pull',
    ['rear_delts'], ['upper_back', 'traps'], ['Rope at face height.', 'Pull to forehead, elbows high.', 'Squeeze rear delts.'], { isolation: true , equip: 'cable' }),
  E('seated_leg_curl', 'Seated Leg Curl', 'Seated leg curl machine', 'lower', 'ham_iso',
    ['hamstrings'], [], ['Knees line up with the machine pivot; thigh pad snug.', 'Lean forward slightly for a bigger hamstring stretch.', 'Curl fully, pause 1 sec, lower slowly.'], { isolation: true, equip: 'machine' }),
  E('db_curl', 'Dumbbell Curl', 'Dumbbells', 'upper', 'arms',
    ['biceps'], ['forearms'], ['Elbows pinned at your sides.', 'Curl up and turn the pinky up; squeeze.', 'Lower under control — no swinging.'], { isolation: true, perHand: true, equip: 'db' }),
  E('plank', 'Plank', 'Bodyweight (floor)', 'lower', 'core',
    ['abs'], ['obliques'], ['Forearms under shoulders; body in one straight line.', 'Squeeze glutes and brace like you\'re about to be punched.', 'Breathe; stop when the hips sag. Log seconds held.'], { isolation: true, timed: true, equip: 'bodyweight' }),
  E('banded_pushup', 'Banded Push-Up (home)', 'Bodyweight + resistance band', 'upper', 'h_push',
    ['chest'], ['front_delts', 'triceps'], ['Band across your upper back, ends under your hands.', 'Hands just outside shoulders; body in a straight line.', 'Chest to an inch off the floor, elbows ~45°.', 'Top of range on all sets → heavier band or slower lowering.'], { bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('calf_raise', 'Standing Calf Raise', 'Calf raise machine / Smith', 'lower', 'calf',
    ['calves'], [], ['Full stretch at bottom.', 'Rise high, pause.', 'Slow lowering.'], { isolation: true , equip: 'machine' }),
  // ---- Coach Brooke swaps for the v1.9 lifts (bodyweight/band = reps only, timed = seconds)
  E('band_pulldown', 'Band Lat Pulldown (home)', 'Resistance band anchored high', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'], ['Anchor band high; kneel or sit facing it.', 'Pull elbows down to your sides; squeeze lats.', 'Slow return. Top of range on all sets → stronger band.'], { bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('assisted_pullup_machine', 'Assisted Pull-Up Machine', 'Assisted pull-up/dip machine', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'], ['Log the ASSISTANCE weight — less = progress.', 'Knees on the pad; full hang to chin over bar.', 'Shoulders down, no kipping.'], { equip: 'machine', assisted: true }),
  E('band_assisted_pullup', 'Band-Assisted Pull-Up', 'Pull-up bar + loop band', 'upper', 'v_pull',
    ['lats'], ['upper_back', 'biceps'], ['Loop band over the bar; knee or foot in the band.', 'Full hang to chin over bar, no kipping.', 'Log reps. Thinner band = progress.'], { bodyweight: true, equip: 'bodyweight' }),
  E('band_row', 'Band Seated Row (home)', 'Resistance band around feet', 'upper', 'h_pull',
    ['upper_back', 'lats'], ['biceps', 'rear_delts'], ['Sit tall, band around your feet.', 'Row elbows back, squeeze shoulder blades.', 'Slow return. Top of range → stronger band.'], { bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('rope_pushdown', 'Rope Pushdown', 'Cable + rope', 'upper', 'arms',
    ['triceps'], [], ['Elbows pinned at your sides.', 'Push down and split the rope at the bottom.', 'Control up.'], { isolation: true, equip: 'cable' }),
  E('overhead_cable_extension', 'Overhead Cable Triceps Extension', 'Cable + rope', 'upper', 'arms',
    ['triceps'], [], ['Face away from the stack, rope behind your head.', 'Elbows point forward; extend fully.', 'Deep stretch on the way back.'], { isolation: true, equip: 'cable' }),
  E('close_grip_pushup', 'Close-Grip Push-Up / Band Pushdown (home)', 'Bodyweight or band', 'upper', 'arms',
    ['triceps'], ['chest', 'front_delts'], ['Hands under shoulders, elbows tucked to your ribs.', 'Or: band anchored high, elbows pinned, push down.', 'Log reps. Top of range → harder band / feet elevated.'], { bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('ez_bar_curl', 'EZ-Bar Curl', 'EZ curl bar', 'upper', 'arms',
    ['biceps'], ['forearms'], ['Grip the angled part, elbows at your sides.', 'Curl up, squeeze.', 'Lower slowly — no swinging.'], { isolation: true, equip: 'barbell' }),
  E('band_curl', 'Band Curl (home)', 'Resistance band', 'upper', 'arms',
    ['biceps'], ['forearms'], ['Stand on the band, elbows at your sides.', 'Curl up, squeeze 1 sec.', 'Slow lowering. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('stability_ball_leg_curl', 'Stability-Ball Leg Curl', 'Stability ball', 'lower', 'ham_iso',
    ['hamstrings'], ['glutes'], ['Heels on the ball, hips up.', 'Curl the ball in while keeping hips high.', 'Slow roll out. Log reps.'], { isolation: true, bodyweight: true, equip: 'bodyweight' }),
  E('band_leg_curl', 'Band Leg Curl (home)', 'Resistance band anchored low', 'lower', 'ham_iso',
    ['hamstrings'], [], ['Anchor band low in front; sit or lie face down.', 'Curl heel to butt, pause.', 'Slow return. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('spanish_squat', 'Spanish Squat (band)', 'Heavy band anchored behind knees', 'lower', 'squat',
    ['quads'], ['glutes'], ['Band behind your knees, anchored to a rack.', 'Sit back, shins vertical, torso upright.', 'Go to ~90°; drive up. Log reps.'], { bodyweight: true, equip: 'bodyweight' }),
  E('heels_elevated_goblet_squat', 'Heels-Elevated Goblet Squat', 'Dumbbell + plate/wedge under heels', 'lower', 'squat',
    ['quads'], ['glutes', 'adductors'], ['Heels on a plate, DB at your chest.', 'Knees travel forward; sit straight down.', 'Full depth, drive up.'], { equip: 'db', smallJump: true }),
  E('band_leg_extension', 'Band Leg Extension (home)', 'Resistance band anchored behind chair', 'lower', 'quad_iso',
    ['quads'], [], ['Sit tall, band around the ankle.', 'Extend fully, squeeze 1 sec.', 'Slow return. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('seated_calf_raise', 'Seated Calf Raise', 'Seated calf raise machine', 'lower', 'calf',
    ['calves'], [], ['Pad snug on lower thighs.', 'Full stretch at bottom, pause.', 'Rise high, slow down.'], { isolation: true, equip: 'machine' }),
  E('leg_press_calf_raise', 'Leg-Press Calf Raise', 'Leg press machine', 'lower', 'calf',
    ['calves'], [], ['Balls of feet on the bottom edge of the platform.', 'Deep stretch, pause.', 'Press through the big toe; safety handles on.'], { isolation: true, equip: 'machine' }),
  E('single_leg_db_calf_raise', 'Single-Leg DB Calf Raise (home)', 'Dumbbell + step', 'lower', 'calf',
    ['calves'], [], ['Ball of one foot on a step, DB in the same hand.', 'Full stretch, pause, rise high.', 'Log the DB weight; do both legs.'], { isolation: true, equip: 'db', tag: 'Home', home: true }),
  E('dead_bug', 'Dead Bug', 'Bodyweight (floor)', 'lower', 'core',
    ['abs'], ['obliques'], ['Low back pressed into the floor.', 'Reach opposite arm and leg out slowly; exhale.', 'Log reps per side.'], { isolation: true, bodyweight: true, equip: 'bodyweight', swapReps: [8, 8], swapNote: 'per side' }),
  E('pallof_press', 'Pallof Press', 'Cable + D-handle (or band)', 'upper', 'core',
    ['obliques', 'abs'], [], ['Stand side-on to the cable, handle at your chest.', 'Press straight out; don\'t let it twist you.', 'Pause 2 sec, return. Log weight; per side.'], { isolation: true, equip: 'cable', swapReps: [10, 10], swapNote: 'per side' }),
  E('side_plank', 'Side Plank', 'Bodyweight (floor)', 'lower', 'core',
    ['obliques'], ['abs'], ['Elbow under shoulder, body in a straight line.', 'Hips high; squeeze glutes.', 'Log seconds per side.'], { isolation: true, timed: true, equip: 'bodyweight', swapReps: [20, 30], swapNote: 'per side' }),
  // ---- v2.0 (Coach Brooke final plan): chest fly, rear delts, arms, calves
  E('cable_fly', 'Cable Fly', 'Dual cable stack + D-handles (chest height)', 'upper', 'chest_iso',
    ['chest'], ['front_delts'], ['Step forward, slight bend in the elbows — keep it fixed.', 'Hug a big tree; hands meet in front of your chest.', 'Deep stretch on the way back, no shrugging.'], { isolation: true, equip: 'cable' }),
  E('pec_deck', 'Pec Deck', 'Pec deck / machine fly', 'upper', 'chest_iso',
    ['chest'], ['front_delts'], ['Seat so handles are at mid-chest.', 'Squeeze the pads together; pause 1 sec.', 'Slow return to a full stretch.'], { isolation: true, equip: 'machine' }),
  E('flat_db_fly', 'Flat DB Fly', 'Dumbbells + flat bench', 'upper', 'chest_iso',
    ['chest'], ['front_delts'], ['Soft elbows, palms facing.', 'Open wide to a deep chest stretch.', 'Bring them up over your chest — stop before they touch.'], { isolation: true, perHand: true, equip: 'db' }),
  E('banded_fly', 'Banded Fly (home)', 'Resistance band anchored behind you', 'upper', 'chest_iso',
    ['chest'], ['front_delts'], ['Band behind you at chest height.', 'Slight elbow bend; hug forward.', 'Slow return. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('reverse_pec_deck', 'Reverse Pec Deck', 'Pec deck (reverse fly)', 'upper', 'rear_delt',
    ['rear_delts'], ['upper_back', 'traps'], ['Face the pad, handles at shoulder height.', 'Sweep arms back wide — lead with the elbows.', 'No shrugging; slow return.'], { isolation: true, equip: 'machine' }),
  E('rear_delt_db_raise', 'Rear-Delt DB Raise', 'Dumbbells (bent over or chest on incline bench)', 'upper', 'rear_delt',
    ['rear_delts'], ['upper_back'], ['Hinge over or lie chest-down on an incline bench.', 'Raise out to the sides, pinkies up.', 'Light weight, slow lowering.'], { isolation: true, perHand: true, equip: 'db' }),
  E('band_pull_apart', 'Band Pull-Apart (home)', 'Resistance band', 'upper', 'rear_delt',
    ['rear_delts'], ['upper_back', 'traps'], ['Arms straight at shoulder height.', 'Pull the band apart to your chest.', 'Slow return. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('db_overhead_extension', 'DB Overhead Triceps Extension', 'Dumbbell (one, both hands)', 'upper', 'arms',
    ['triceps'], [], ['Sit tall, one DB overhead in both hands.', 'Lower behind your head — elbows forward.', 'Extend fully; deep stretch each rep.'], { isolation: true, equip: 'db' }),
  E('ez_skull_crusher', 'EZ-Bar Skull Crusher', 'EZ curl bar + flat bench', 'upper', 'arms',
    ['triceps'], [], ['Lie flat, bar over your eyes.', 'Bend elbows only — lower to the forehead/behind the head.', 'Extend fully; elbows stay in.'], { isolation: true, equip: 'barbell' }),
  E('band_overhead_extension', 'Band Overhead Extension (home)', 'Resistance band', 'upper', 'arms',
    ['triceps'], [], ['Stand on the band, hands behind your head.', 'Extend overhead, elbows forward.', 'Slow return. Top of range → stronger band.'], { isolation: true, bodyweight: true, equip: 'bodyweight', tag: 'Home', home: true }),
  E('smith_calf_raise', 'Smith Standing Calf Raise', 'Smith machine + plate or step under toes', 'lower', 'calf',
    ['calves'], [], ['Full stretch with a 1 s pause at the bottom.', 'Full squeeze at the top.'], { isolation: true, equip: 'smith' }),
  E('smith_seated_calf_raise', 'Smith Seated Calf Raise', 'Smith machine + bench + plate under toes', 'lower', 'calf',
    ['calves'], [], ['Bar padded across the knees; toes on a plate.', 'Full stretch at the bottom, pause.', 'Rise high, slow down.'], { isolation: true, equip: 'smith' }),
];

EXERCISES.push(...EXTRA_EXERCISES); // v2.5.0 plan-builder lifts
export const EX_BY_ID = Object.fromEntries(EXERCISES.map(e => [e.id, e]));

export function exercise(id) {
  return EX_BY_ID[id] || { id, name: id, equipment: '', region: 'upper', pattern: 'other', primary: [], secondary: [], cues: [] };
}

export function demoUrl(ex) {
  const q = `${ex.name} proper form tutorial`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

export function watchUrl(ex) {
  return ex?.video?.id ? `https://www.youtube.com/watch?v=${ex.video.id}` : demoUrl(ex);
}

/** youtube-nocookie embed, or null if this lift has no verified video. */
export function embedUrl(ex) {
  if (!ex?.video?.id) return null;
  return `https://www.youtube-nocookie.com/embed/${ex.video.id}?rel=0&modestbranding=1&playsinline=1`;
}

// Verified via YouTube oEmbed (200). Never invent IDs.
export const VIDEOS = {
  bench_press: { id: 'BYKScL2sgCs', title: 'How to Bench Press', channel: 'Alan Thrall (Untamed Strength)' },
  db_bench_press: { id: 'SHsUIZiNdeY', title: 'Dumbbell Bench Press (BETTER CHEST ACTIVATION!)', channel: 'ATHLEAN-X' },
  smith_bench_press: { id: 'O5viuEPDXKY', title: 'Smith Machine Bench Press', channel: 'Renaissance Periodization' },
  machine_chest_press: { id: '0Wa9CfRXUkA', title: 'Hammer Machine Chest Press', channel: 'Renaissance Periodization' },
  incline_db_press: { id: '5CECBjd7HLQ', title: 'Incline Dumbbell Press', channel: 'Renaissance Periodization' },
  incline_smith_press: { id: '8urE8Z8AMQ4', title: 'Smith Machine Incline Press', channel: 'Renaissance Periodization' },
  incline_machine_press: { id: 'TrTSvn5-MTk', title: 'Incline Machine Chest Press', channel: 'Renaissance Periodization' },
  incline_bb_press: { id: 'lJ2o89kcnxY', title: 'Incline Medium Grip Bench Press', channel: 'Renaissance Periodization' },
  seated_db_shoulder_press: { id: 'HzIiNhHhhtA', title: 'Seated Dumbbell Shoulder Press', channel: 'Renaissance Periodization' },
  machine_shoulder_press: { id: 'WvLMauqrnK8', title: 'Machine Shoulder Press', channel: 'Renaissance Periodization' },
  smith_shoulder_press: { id: 'OLqZDUUD2b0', title: 'Smith Machine Seated Shoulder Press', channel: 'Renaissance Periodization' },
  landmine_press: { id: 'x071zV-Bo2E', title: 'Exercise Index - Landmine Shoulder Press', channel: 'mountaindog1' },
  chest_supported_row: { id: '0UBRfiO4zDs', title: 'Chest Supported Row', channel: 'Renaissance Periodization' },
  chest_supported_tbar_row: { id: 'yPis7nlbqdY', title: 'T Bar Row', channel: 'Renaissance Periodization' },
  seated_cable_row: { id: 'UCXxvVItLoM', title: 'Seated Cable Row', channel: 'Renaissance Periodization' },
  machine_row: { id: '5XfV6hvcxCE', title: 'Improve Your Machine Rows For A Bigger Back', channel: 'Renaissance Periodization' },
  lat_pulldown: { id: 'EUIri47Epcg', title: 'Normal Grip Pulldown', channel: 'Renaissance Periodization' },
  machine_pulldown: { id: '--utaPT7XYQ', title: 'Parallel Pulldown', channel: 'Renaissance Periodization' },
  assisted_pullup: { id: '8ygapPMYK1I', title: 'Assisted Normal Grip Pullup', channel: 'Renaissance Periodization' },
  cable_lateral_raise: { id: 'lq7eLC30b9w', title: 'Leaning Cable Lateral Raise', channel: 'Renaissance Periodization' },
  db_lateral_raise: { id: 'OuG1smZTsQQ', title: 'Lateral Raise', channel: 'Renaissance Periodization' },
  machine_lateral_raise: { id: '0o07iGKUarI', title: 'Machine Lateral Raise', channel: 'Renaissance Periodization' },
  leaning_db_lateral: { id: 'qWif_7SOYpQ', title: 'How To Perform the Leaning Lateral Raise | Shoulders Exercise Tutorial', channel: 'Buff Dudes Workouts' },
  box_squat: { id: 'rRihE4weYg4', title: 'How to Box Squat (feat. Donnie Thompson)', channel: 'Squat University' },
  hack_squat: { id: 'rYgNArpwE7E', title: 'Hack Squat', channel: 'Renaissance Periodization' },
  goblet_box_squat: { id: 'nfX7IFK9UNI', title: 'How to do a Goblet Squat  | Proper Form & Technique | NASM', channel: 'National Academy of Sports Medicine (NASM)' },
  romanian_deadlift: { id: '_oyxCn2iSjU', title: 'HOW TO DO ROMANIAN DEADLIFTS (RDLs): Build Beefy Hamstrings With Perfect Technique', channel: 'Jeff Nippard' },
  db_romanian_deadlift: { id: 'cYKYGwcg0U8', title: 'Dumbbell Stiff Legged Deadlift', channel: 'Renaissance Periodization' },
  back_extension_45: { id: 'H8Swl1N-uis', title: 'STOP Doing Back Extensions Like This!', channel: 'Squat University' },
  leg_press: { id: 'yZmx_Ac3880', title: 'Leg Press', channel: 'Renaissance Periodization' },
  smith_squat: { id: '-eO_VydErV0', title: 'Feet Forward Smith Squat', channel: 'Renaissance Periodization' },
  belt_squat: { id: 'sgJhPSFQ_Og', title: 'How to perform a belt squat | Peter Attia', channel: 'Peter Attia MD' },
  trap_bar_deadlift: { id: 'TU2xZ7s4jus', title: 'The Trap Bar Deadlift', channel: 'Alan Thrall (Untamed Strength)' },
  bb_deadlift_blocks: { id: 'jfSxbT-65ow', title: 'The Block/Rack Pull: Untamed Special', channel: 'Alan Thrall (Untamed Strength)' },
  db_deadlift: { id: 'JNpUNRPQkAk', title: 'The Dumbbell Deadlift', channel: 'CrossFit' },
  split_squat: { id: 'jNihW0WDIL4', title: 'Split Squat', channel: 'Renaissance Periodization' },
  db_reverse_lunge: { id: 'TQfhY5oJ_Sc', title: 'Reverse Lunge', channel: 'Renaissance Periodization' },
  bulgarian_split_squat: { id: 'hPlKPjohFS0', title: 'The PERFECT Bulgarian Split Squat (Avoid These Errors!)', channel: 'Squat University' },
  hip_thrust: { id: 'kqi4_EPpwCk', title: 'How To Do Hip Thrusts The Right Way', channel: 'Renaissance Periodization' },
  glute_drive_machine: { id: 'ZSPmIyX9RZs', title: 'Machine Hip Thrust', channel: 'Renaissance Periodization' },
  single_leg_db_hip_thrust: { id: 'baTlVyx3RS8', title: 'Single Leg Hip Thrust', channel: 'Bret Contreras Glute Guy' },
  cable_triceps_pushdown: { id: '6Fzep104f0s', title: 'Cable Triceps Pushdown', channel: 'Renaissance Periodization' },
  seated_leg_curl: { id: 'Orxowest56U', title: 'Seated Leg Curl', channel: 'Renaissance Periodization' },
  calf_raise: { id: 'VArtkSV3eN0', title: 'How to Do Standing Calf Raises CORRECTLY (Stop Making These Mistakes!)', channel: 'Colossus Fitness' },
  db_curl: { id: 'iixND1P2lik', title: 'Alternating Dumbbell Curl', channel: 'Renaissance Periodization' },
  leg_extension: { id: 'm0FOpMEgero', title: 'Leg Extension', channel: 'Renaissance Periodization' },
  plank: { id: 'mwlp75MS6Rg', title: 'How to do a Plank | Proper Form & Technique | NASM', channel: 'National Academy of Sports Medicine (NASM)' },
  banded_pushup: { id: 'cOFwFzzLFWw', title: 'Movement Demo - Push Ups With Bands', channel: 'Rogue Fitness' },
  // v2.0 final plan lifts + swaps (oEmbed-verified 2026-11-13)
  cable_fly: { id: "4mfLHnFL0Uw", title: "Cable Flye", channel: "Renaissance Periodization" },
  pec_deck: { id: "O-OBCfyh9Fw", title: "Pec Deck Flye", channel: "Renaissance Periodization" },
  flat_db_fly: { id: "JFm8KbhjibM", title: "Flat Dumbbell Flye", channel: "Renaissance Periodization" },
  banded_fly: { id: "yVcEkvgymt8", title: "Band Chest Fly", channel: "Men's Health" },
  face_pull: { id: "-MODnZdnmAQ", title: "Cable Rope Facepull", channel: "Renaissance Periodization" },
  reverse_pec_deck: { id: "5YK4bgzXDp0", title: "Machine Reverse Flye", channel: "Renaissance Periodization" },
  rear_delt_db_raise: { id: "34gVHrkaiz0", title: "Bent Lateral Raise", channel: "Renaissance Periodization" },
  band_pull_apart: { id: "bYsgk9SrJ48", title: "How to Do Band Pull Aparts: A Guide from Physical Therapists", channel: "Hinge Health" },
  cable_curl: { id: "opFVuRi_3b8", title: "Cable EZ Bar Curl", channel: "Renaissance Periodization" },
  db_overhead_extension: { id: "-Vyt2QdsR7E", title: "How To: Standing Overhead Dumbbell Tricep Extension", channel: "ScottHermanFitness" },
  ez_skull_crusher: { id: "GaK2da6B2zM", title: "EZ Bar Skull Crushers: How To", channel: "Hammer Fitness" },
  band_overhead_extension: { id: "8-q04odgg4M", title: "Resistance Band Overhead Tricep Extension", channel: "Ambitious Athletics" },
  smith_seated_calf_raise: { id: "PgWEWfllFIE", title: "Smith Machine Seated Calf Raise", channel: "RADCENTRE" },
  // Coach Brooke swaps (oEmbed-verified 2026-11-13)
  single_arm_cable_pulldown: { id: "r68DrqhNSis", title: "Exercise Index -  Single Arm Pulldown", channel: "mountaindog1" },
  band_pulldown: { id: "8oRWrUxU-6I", title: "Banded Lat Pulldown At Home", channel: "Beyond Fitness Coaching" },
  assisted_pullup_machine: { id: "gx0RWT7WbmA", title: "How To PROPERLY Use The Assisted Pull Up Machine (DO MORE PULL UPS)", channel: "Colossus Fitness" },
  band_assisted_pullup: { id: "B_VkNQS5YLs", title: "How to do a Band Assisted Pull-Up | Proper Form & Technique | NASM", channel: "National Academy of Sports Medicine (NASM)" },
  band_row: { id: "qcWV51tONJ8", title: "Seated Rows with Resistance Band", channel: "MGHOrthopaedics" },
  one_arm_db_row: { id: "k2kVniB5eQI", title: "RP 1-Arm Dumbbell Row", channel: "Renaissance Periodization" },
  rope_pushdown: { id: "-xa-6cQaZKY", title: "Rope Pushdown", channel: "Renaissance Periodization" },
  overhead_cable_extension: { id: "1u18yJELsh0", title: "Cable Overhead Triceps Extension", channel: "Renaissance Periodization" },
  close_grip_pushup: { id: "2cdIRe5tcqI", title: "Close Grip Pushup", channel: "Atomic Athlete" },
  ez_bar_curl: { id: "tJIFTI9wZOw", title: "EZ Bar Curl For Growth | Targeting The Muscle", channel: "Renaissance Periodization" },
  band_curl: { id: "pXS-fSPWpk8", title: "Resistance Band Bicep Curls", channel: "SKLZ" },
  lying_leg_curl: { id: "n5WDXD_mpVY", title: "Lying Leg Curl", channel: "Renaissance Periodization" },
  stability_ball_leg_curl: { id: "XkESHgkTdFw", title: "Swiss Ball Hamstring Curl | Nuffield Health", channel: "Nuffield Health" },
  band_leg_curl: { id: "M_dUNslNjBU", title: "Seated Band Leg Curl", channel: "Men's Health" },
  spanish_squat: { id: "hgFxm5KIF7M", title: "How to Set Up and Perform Spanish Squats Correctly (Don't Make This Mistake!)", channel: "E3 Rehab" },
  heels_elevated_goblet_squat: { id: "GPzRf3sfpbU", title: "Heels Elevated Goblet Squat", channel: "The Active Life" },
  band_leg_extension: { id: "br9nFKXJIKc", title: "How to Set Up, Perform, and Program Banded Leg Extensions at Home (Strength, Hypertrophy, Rehab)", channel: "E3 Rehab" },
  seated_calf_raise: { id: "6O5hh1rBtx8", title: "How to PROPERLY Calf Raise (SEATED CALF RAISE TIPS)", channel: "Colossus Fitness" },
  leg_press_calf_raise: { id: "KxEYX_cuesM", title: "Leg Press Calves", channel: "Renaissance Periodization" },
  single_leg_db_calf_raise: { id: "hP6ntc92ASk", title: "Single-Leg Dumbbell Calf Raise", channel: "Testosterone Nation" },
  dead_bug: { id: "GbSC02oU3To", title: "How to Do a Dead Bug: A Guide from Physical Therapists", channel: "Hinge Health" },
  pallof_press: { id: "QGrE4L2o4J0", title: "Pallof Press | Core Strengthening Exercise", channel: "Dr. Carl Baird" },
  side_plank: { id: "NXr4Fw8q60o", title: "How to Do a Side Plank | Ab Workout", channel: "Howcast" },
};

for (const ex of EXERCISES) {
  if (VIDEOS[ex.id]) ex.video = VIDEOS[ex.id];
}

// Coach Brooke's ranked swap lists (exactly 3, in order) for each primary lift.
export const DRE_SWAPS = {
  bench_press: ['db_bench_press', 'smith_bench_press', 'machine_chest_press'],
  chest_supported_row: ['chest_supported_tbar_row', 'seated_cable_row', 'machine_row'],
  seated_db_shoulder_press: ['machine_shoulder_press', 'smith_shoulder_press', 'landmine_press'],
  box_squat: ['smith_box_squat', 'hack_squat', 'goblet_box_squat'],
  romanian_deadlift: ['db_romanian_deadlift', 'smith_rdl', 'back_extension_45'],
  leg_press: ['hack_squat', 'smith_squat', 'belt_squat'],
  lat_pulldown: ['single_arm_cable_pulldown', 'machine_pulldown', 'band_pulldown'],
  incline_db_press: ['incline_smith_press', 'incline_machine_press', 'incline_bb_press'],
  cable_lateral_raise: ['db_lateral_raise', 'machine_lateral_raise', 'leaning_db_lateral'],
  trap_bar_deadlift: ['bb_deadlift_blocks', 'db_deadlift', 'smith_deadlift'],
  split_squat: ['smith_split_squat', 'db_reverse_lunge', 'bulgarian_split_squat'],
  hip_thrust: ['smith_hip_thrust', 'glute_drive_machine', 'single_leg_db_hip_thrust'],
  // v1.9 lifts — Coach Brooke's ranked swaps (items tagged Home are home options)
  assisted_pullup: ['assisted_pullup_machine', 'lat_pulldown', 'band_assisted_pullup'],
  seated_cable_row: ['machine_row', 'one_arm_db_row', 'band_row'],
  cable_triceps_pushdown: ['rope_pushdown', 'overhead_cable_extension', 'close_grip_pushup'],
  db_curl: ['cable_curl', 'ez_bar_curl', 'band_curl'],
  seated_leg_curl: ['lying_leg_curl', 'stability_ball_leg_curl', 'band_leg_curl'],
  leg_extension: ['spanish_squat', 'heels_elevated_goblet_squat', 'band_leg_extension'],
  calf_raise: ['seated_calf_raise', 'leg_press_calf_raise', 'single_leg_db_calf_raise'],
  plank: ['dead_bug', 'pallof_press', 'side_plank'],
  // v2.0 final plan — Coach Brooke's ranked swaps for the new lifts
  cable_fly: ['pec_deck', 'flat_db_fly', 'banded_fly'],
  face_pull: ['reverse_pec_deck', 'rear_delt_db_raise', 'band_pull_apart'],
  overhead_cable_extension: ['db_overhead_extension', 'ez_skull_crusher', 'band_overhead_extension'],
  cable_curl: ['ez_bar_curl', 'db_curl', 'band_curl'],
  lying_leg_curl: ['seated_leg_curl', 'stability_ball_leg_curl', 'band_leg_curl'],
  seated_calf_raise: ['leg_press_calf_raise', 'smith_seated_calf_raise', 'single_leg_db_calf_raise'],
};

// Coach Brooke's home swaps (no gym) — shown after the ranked list, tagged "Home".
export const HOME_SWAPS = {
  bench_press: ['banded_pushup'],
};

/** Brooke's ranked swaps for a lift (exactly 3). Items with home:true are home swaps (tagged "Home"). */
/** Swaps: Coach Brooke's final plan list (ranked, #1 first) for plan lifts; older swap lists for anything else. */
export function alternatives(id) {
  const ids = planOf(id).swaps || DRE_SWAPS[id] || [];
  return ids.map(exercise);
}
export function homeAlternatives(id) {
  return (planOf(id).home || (planOf(id).swaps ? [] : HOME_SWAPS[id]) || []).map(id2 => ({ ...exercise(id2), tag: 'Home', home: true }));
}

/** How a lift is logged: 'weight' (default), 'assisted' (assistance lb, less = better), 'timed' (seconds), 'reps' (bodyweight/band). */
export function kindOf(ex) {
  if (!ex) return 'weight';
  return ex.timed ? 'timed' : ex.bodyweight ? 'reps' : ex.assisted ? 'assisted' : 'weight';
}
