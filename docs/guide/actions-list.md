# Actions and tags

This page lists every action, moment and shot tag that Pawscript can add, and what each one changes.

An action tells Pawscript what happens in the video from one frame on. For example, **Handjob** at 0:20 makes Fusion track compare the hand with the penis, and Autorange keeps the strokes between 55 and 95. Under **Anal penetration** the same stretch compares the penis with the hips of the Bottom, and the strokes grow to the full 0 to 100.

![The timeline with the Actions row lit: Teasing, Penetration and Idle, and the modifiers Reshape, Humanize, Pull out, Wriggle and Tremolo on them](img/actions-row.png)

*The Actions row stands between the time and the shots. Each action fills it up to the next one, and the modifiers and moments lie on top.*

This page is a list to look things up in. [Acts and how to script them](acts.md) tells what to paint for each act and what usually goes wrong.

## The Add menu

> **Reference**  
> Row: **Actions**  
> Menu: **Edit > Timeline > Add > Add an action, modifier or camera type**  
> Key: `Shift+A`  

The menu adds anything that lies on the timeline. Typing searches all of it at once, so `Shift+A`, `rim`, `Enter` adds **Rimming** without opening a submenu.

[![The Add menu is opened over a shot, an action is added, and its edge is dragged](img/loop-actions.webp)](img/loop-actions.mp4)

**End … here**
: Moves the end of the modifier or secondary action that was added last to the playhead. The entry is there only if that one was added from the playhead, with no shot or range, and it goes with the next drag on the timeline.

**Action**
: Adds one of the actions on this page. It starts at the playhead and runs until the next action.

**Secondary action**
: Adds a second act over the action. See [Secondary actions](#secondary-actions).

**Modifier**
: Adds a mark that shapes the strokes under it. **Last used** at the top holds the last three. See [Modifiers](#modifiers).

**Moment**
: Adds a mark on the frame of the playhead. See [Moments](#moments).

**Camera**
: Sets the camera type of the shot at the playhead, or of the shot under the pointer. See [Shot tags](#shot-tags).

**Cutaway**
: Marks that shot as a cutaway, **Bridged** or **Tracked**.

**New action…**
: Makes an action with a name of your own. See [Your own actions](#your-own-actions).

An action, a secondary action or a modifier covers more than one frame, and the place where the menu is opened decides how much:

- With the pointer on a shot in the Shots row, it covers that shot.
- With the playhead inside a range set with `I` and `O`, it covers the range. A shot inside the range that is pointed at gives the range too.
- Elsewhere it starts at the playhead. A modifier or secondary action is then 4 seconds long, which [**Length of a new range**](settings-reference.md#timeline) changes.

## The card of an action

> **Reference**  
> Row: **Actions**  
> Menu: **Edit > Timeline > Add > New action at the playhead, then pick what it is**  
> Key: `Shift+K`, or a double-click on an action  

The card names an action. Type the name in the field and press `Enter`, or build the act from its parts with the buttons. A row of buttons shows once the row before it has a pick.

**who**
: The character that receives, **Bottom** or **Top**. If the one called Bottom licks the Top, pick **Top**. In a **Solo** video the choice is the actor or the toy.

**where**
: The part that receives, such as **anus**, **mouth** or **penis**. Parts that the [character cards](painting.md#characters) mark as absent are left out. **other** is anywhere else, and it tracks as the general act.

**what**
: The part that gives, such as **penis**, **tongue** or **hand**.

**whose**
: The character that the giving part belongs to. **(self)** makes it an act of one character alone, such as **Self penetration**.

**which**
: The name of the act, where one pair of parts has several. A toy in an anus can be **Anal toy**, **Dildo sitting** or **Pegging**.

**Type an action or a part**
: The field for typing. It finds actions by their names and by everyday words, such as `blowjob`, `bj`, `rimjob`, `onahole` or `talking`. The first match is taken with `Enter`.

**more**
: The actions that are picked in one click, without who and where: **Presenting**, **Teasing**, **Spreading**, **Sniffing**, **Stroking**, **Look down**, **Line up** and **Idle**. **New action…** at the end makes [one of your own](#your-own-actions).

**yours**
: The actions you made. A right-click has **Rename…** and **Delete**.

## How to read the tables

**Compares**
: The two parts whose distance makes the stroke. Paint both, except where one part stands alone, as for **Fellatio** or a toy. Its stroke is how much of the part still shows. **Hips** stands for the lower body, and the part to paint for it is **torso**, over the hips.

**Depth**
: The band Autorange uses. The names are explained in the next table. With Autorange off, an action does not change the depth.

**Often confused with**
: The action that looks similar, and how to tell them apart.

**Bottom** receives and **Top** gives. The two can be swapped in the card of the action, under **who**.

| Depth | At the start of the action | At the end |
|---|---|---|
| Full | 65 to 100 | 0 to 100 |
| Mouth | 70 to 100 | 40 to 95 |
| Hand | 55 to 95 | 55 to 95 |
| Tip | 70 to 100 | 70 to 100 |

![The four depths as bands from the start of an action to its end: Full and Mouth get deeper, Hand and Tip stay level](img/depth-bands.png)

A value of 100 is all the way out and 0 is all the way in. [Autorange](autorange.md#what-each-act-gets) describes how the depth builds up between the start and the end.

If a table does not say otherwise, the shot is tracked and its strokes play.

## Presenting

A body on show, or contact without going in. These actions are blue on the Actions row.

| Action | What it means | What it changes | Often confused with |
|---|---|---|---|
| **Presenting** | A body part is shown to the camera or the partner | Holds still. No tracked strokes play | **Idle**, where nobody shows anything |
| **Teasing** | The tip rubs or presses at the hole and stays out | Compares penis and hips. Depth: Tip | **Hotdogging**, where the shaft slides between the cheeks |
| **Spreading** | The hole or the cheeks are held open | Same as **Presenting** | **Presenting** |
| **Sniffing** | A nose on the body, no licking | Same as **Presenting** | **Rimming**, which has a tongue |

**Presenting**, **Spreading** and **Sniffing** are the same to the tracker and the script, so pick the one whose name helps you. Fusion track still follows the parts there, and a **Throbbing** or a **Winking** laid over them plays. To play the tracked strokes there after all, use the run on that shot. See [What the script plays](tracking.md#what-the-script-plays).

How to script them: [Teasing](acts.md#teasing), [Presenting, Spreading and Sniffing](acts.md#presenting-spreading-and-sniffing).

## Oral

A mouth or a tongue gives or receives. These actions are green. Every entry has the depth Mouth, except **Kissing** and **Spitroast**.

| Action | What it means | Compares | Often confused with |
|---|---|---|---|
| **Fellatio** | A penis in a mouth. `blowjob` and `deep throat` find it too | penis, or the head if the penis cannot be followed | **Penis licking**, where the penis stays outside the mouth |
| **Autofellatio** | A character sucks its own penis | its own penis, or its head | **Fellatio**, which needs two characters |
| **Cunnilingus** | A tongue or mouth on a vagina. `eating out` finds it too | head and hips or thighs | **Tongue fucking (vagina)**, where the tongue goes in |
| **Rimming** | A tongue on an anus. `rimjob` finds it too | head and hips or thighs | **Tongue fucking (anus)**, where the tongue goes in |
| **Penis licking** | A tongue along a penis | head and penis or balls | **Fellatio** |
| **Sheath licking** | A tongue on a sheath | head and hips or thighs | **Tongue in sheath** |
| **Tongue fucking (anus)**, **Tongue fucking (vagina)** | A tongue goes in and out | head and hips or thighs | **Rimming**, **Cunnilingus** |
| **Tongue in sheath** | A tongue goes into a sheath | head and hips or thighs | **Sheath licking** |
| **Kissing** | Mouth on mouth. Depth: Hand | the two heads | **Fellatio** |
| **Spitroast** | One penis in the mouth and one in the anus. Depth: Full | the penis of the first Top, and the head and hips of the Bottom | **Double penetration**, with both in the lower body |
| **Licking (other part)** | A tongue anywhere else | head and hips or thighs | the entries with a named part |

How to script them: [Fellatio](acts.md#fellatio), [Rimming, Cunnilingus and licking](acts.md#rimming-cunnilingus-and-licking), [Kissing](acts.md#kissing), [Double penetration and Spitroast](acts.md#double-penetration-and-spitroast).

## Manual

A hand, a foot or a tail does the work. These actions are light blue.

| Action | What it means | Compares | Depth | Often confused with |
|---|---|---|---|---|
| **Handjob** | A hand on the partner's penis | hand and penis, balls or hips | Hand | **Masturbation (penis)** |
| **Masturbation (penis)** | A hand on the character's own penis. `jerking off` finds it too | hand and own penis, balls or hips | Hand | **Handjob** |
| **Masturbation (vagina)** | A hand on the character's own vagina | hand and own hips | Hand | **Vaginal fingering**, done by the partner |
| **Stroking** | The same as **Masturbation (penis)**, as a quick entry with no characters to pick | hand and own penis, balls or hips | Hand | **Handjob**. It does not look for the partner's hand |
| **Footjob** | Feet on a penis | foot and penis or hips | Hand | **Thighjob** |
| **Tailjob** | The partner's tail around a penis | tail and penis, balls or hips | Hand | **Tail penetration** |
| **Tailjob (self)** | The character's own tail around its penis | tail and own penis or balls | Hand | **Tailjob** |
| **Anal fingering**, **Vaginal fingering**, **Slit fingering**, **Sheath fingering** | Fingers go in | hand and hips or thighs | Hand | **Fisting**, where the whole hand goes in |
| **Fingering (other part)** | Fingers anywhere else | hand and hips or thighs | Hand | the entries with a named part |
| **Anal fisting**, **Vaginal fisting** | A whole hand goes in | forearm and hips or thighs | Full | **Fingering** |
| **Tail penetration (anus)**, **Tail penetration (vagina)** | A tail goes in | tail and hips or thighs | Full | **Tentacle**, which is not part of a character |

For fisting, paint the forearm, because the hand is hidden inside. When fingers, a fist or a tail goes in, SAM also measures how much of the painted part shows. Where that reading is sure, it sets the depth.

How to script them: [Handjob and Masturbation](acts.md#handjob-and-masturbation), [Fingering and Fisting](acts.md#fingering-and-fisting), [Footjob and Tailjob](acts.md#footjob-and-tailjob), [Tentacle and Tail penetration](acts.md#tentacle-and-tail-penetration).

## Rubbing

Bodies slide against each other and nothing goes in. These actions are lime.

| Action | What it means | Compares | Depth | Often confused with |
|---|---|---|---|---|
| **Frottage** | Two penises rub together | the hips or thighs of both | Full | **Docking**, where one goes into the sheath of the other |
| **Hotdogging** | A penis slides between the cheeks | penis and the partner's hips | Hand | **Anal penetration**, **Teasing** |
| **Lap grinding** | A butt grinds on a lap. `humping` finds it too | the hips or thighs of both | Full | **Hotdogging** |
| **Thighjob** | A penis between the thighs | penis and the partner's thighs or hips | Hand | **Vaginal penetration** |
| **Titfuck** | A penis between the breasts | breasts and penis or hips | Hand | **Fellatio**, if the tip reaches the mouth |
| **Tribadism** | Two vaginas rub together | the hips or thighs of both | Full | **Lap grinding** |
| **Facesitting (butt)**, **Facesitting (vagina)** | One sits on the face of the other and moves | the sitter's hips and the other's head | Hand | **Rimming**, **Cunnilingus**, where the head moves |

How to script them: [Titfuck, Thighjob and Hotdogging](acts.md#titfuck-thighjob-and-hotdogging), [Frottage, Lap grinding and Tribadism](acts.md#frottage-lap-grinding-and-tribadism), [Facesitting](acts.md#facesitting).

## Vaginal / slit

A penis goes in and out. These actions are yellow, and every entry has the depth Full.

| Action | What it means | Compares | Often confused with |
|---|---|---|---|
| **Vaginal penetration** | A penis in a vagina. `sex` finds it too | penis or hips, and the hips or thighs of the Bottom | **Anal penetration**. Both track the same way |
| **Slit penetration** | A penis in a genital slit | penis or hips, and the hips or thighs of the Bottom | **Vaginal penetration** |
| **Docking** | A penis goes into the sheath of the other | penis or hips, and the hips or thighs of the Bottom | **Frottage** |
| **Self penetration (vagina)**, **Self penetration (slit)** | A character's own penis goes into itself | its penis and its own hips or thighs | **Masturbation** |
| **Penetration (other part)** | A penis goes in anywhere else | penis or hips, and the hips or thighs of the Bottom | the entries with a named part |

How to script them: [Penetration](acts.md#anal-vaginal-and-slit-penetration), [Self penetration and Docking](acts.md#self-penetration-and-docking).

## Anal

A penis goes in and out of an anus. These actions are orange, and every entry has the depth Full.

| Action | What it means | Compares | Often confused with |
|---|---|---|---|
| **Anal penetration** | A penis in an anus | penis or hips, and the hips or thighs of the Bottom | **Vaginal penetration**. Both track the same way |
| **Double penetration** | A penis in the anus and one in the vagina. `dp` finds it too | penis or hips, and the hips or thighs of the Bottom | **Spitroast**, with one in the mouth |
| **Self penetration** | A character's own penis in its own anus | its penis and its own hips or thighs | **Masturbation** |

How to script them: [Penetration](acts.md#anal-vaginal-and-slit-penetration), [Double penetration and Spitroast](acts.md#double-penetration-and-spitroast).

## Knot

The Add menu shows this group only if you made an action of your own in it. A knot is marked on top of a penetration instead: **Knotting** for a knot that goes in and out, **Tie** and **Untie** for one that goes in and stays. See [Knotting, Tie and Untie](acts.md#knotting-tie-and-untie).

## Toy

A toy, a sleeve or a tentacle. These actions are violet. Paint a dildo as the penis of a **Toy** and a tentacle as a **Tentacle**, because each is a character of its own.

| Action | What it means | Compares | Depth | Often confused with |
|---|---|---|---|---|
| **Anal toy**, **Vaginal toy** | A hand moves a toy in and out | the toy alone, or the hand that holds it and hips or thighs | Full | **Dildo sitting** |
| **Dildo sitting (anus)**, **Dildo sitting (vagina)** | The body moves on a toy that stands still | the toy alone, or the hand that holds it and hips or thighs | Full | **Anal toy**, **Vaginal toy** |
| **Pegging** | A strap-on in an anus | the toy alone, or the hand that holds it and hips or thighs | Full | **Anal penetration**, with a real penis |
| **Strap-on** | A strap-on in a vagina | the toy alone, or the hand that holds it and hips or thighs | Full | **Vaginal penetration**, with a real penis |
| **Toy (other part)** | A toy anywhere else | the toy alone, or the hand that holds it and hips or thighs | Full | the entries with a named part |
| **Fleshlight** | A penis in a sleeve. `onahole` and `sleeve` find it too | hand and own penis, balls or hips | Hand | **Masturbation (penis)** |
| **Tentacle (anus)**, **Tentacle (vagina)**, **Tentacle (other)** | A tentacle goes in | the tentacle alone, by how much of it shows | Full | **Tail penetration** |
| **Tentacle (mouth)** | A tentacle in a mouth | the tentacle alone, by how much of it shows | Mouth | **Fellatio** |

**Anal toy**, **Dildo sitting (anus)** and **Pegging** are the same to the tracker and the script. So are **Vaginal toy**, **Dildo sitting (vagina)** and **Strap-on**.

How to script them: [Toys and Pegging](acts.md#toys-and-pegging), [Fleshlight](acts.md#fleshlight), [Tentacle and Tail penetration](acts.md#tentacle-and-tail-penetration).

## Moving

No act, or the time between two acts. These actions are gray. They are not offered as a secondary action.

| Action | What it means | What plays | Often confused with |
|---|---|---|---|
| **Look down** | The camera or the character looks down at the body | One slow move to the next stroke | **Line up** |
| **Line up** | The tip is brought to the hole | One slow move to the next stroke | **Teasing**, where the tip already rubs. **Push in**, for the first slow entry |
| **Idle** | Talking, posing or a pause | Holds still at the top. Not tracked | **Presenting**, which is tracked |

**Look down** and **Line up** are the same to the tracker and the script. A gap between two actions makes the same slow move without a mark.

How to script them: [Dialogue, pauses and positioning](acts.md#dialogue-pauses-and-positioning).

## An action with a ?

A `?` is an action with no name. The tagger adds it where it sees something explicit and cannot name it, and `Shift+K` adds one until a name is typed. The tracked strokes play under it, at the depth that Autorange gives the act before it. A `?` with no act before it gets the depth of a penetration.

Click the `?` and name it. See [An act with no name](acts.md#an-act-with-no-name).

## Your own actions

An action with a name that the list does not have, such as **Kneading**. Its family gives it the color, the parts that are compared and the depth, and the name is only a label.

To make one:

1. Press `Shift+A` and pick **Action**, then **New action…**.
2. Type a name.
3. Pick a family.
4. Press **Add action**.

The action is now in the Add menu of every project. To rename or delete it, right-click it under **yours** in [the card of an action](#the-card-of-an-action). Marks that already use it stay as they are.

**New action name**
: The name on the Actions row, up to 40 characters. If one of your actions has that name already, **Add action** adds that one.

**Family**
: The group the action belongs to. It sets the color, the parts that are compared and the depth. Pick it by how the action moves and not by its name, because the family is all the tracker knows about it.

| Family | Compares | Depth |
|---|---|---|
| **Presenting** | nothing. It holds still, like **Presenting** | |
| **Oral** | the Bottom's head and the Top's penis, balls or hips. Paint both | Mouth |
| **Manual** | hand and penis, balls or hips, like **Handjob** | Hand |
| **Rubbing** | the hips or thighs of both, like **Lap grinding** | Full |
| **Vaginal / slit**, **Anal**, **Knot** | penis or hips, and the hips or thighs of the Bottom | Full |
| **Toy** | the hand that holds the toy, and hips or thighs. To follow the toy alone, use **Anal toy** or **Vaginal toy** | Full |
| **Moving** | whatever parts are painted. It is tracked and its strokes play | that of the act before it |

## Secondary actions

A secondary action is a second act over the main one, such as a handjob during penetration. Every action above can be one, except **Look down**, **Line up** and **Idle**. Its mode decides what it changes: **Blend**, **Override** or **Ignore**. See [Secondary actions](timeline.md#secondary-actions).

**Presenting**, **Spreading** and **Sniffing** have no moving parts, so as a secondary action they are labels in every mode.

## Modifiers

A modifier changes the strokes under it. The **Modifier** submenu has the groups of the [Modifier reference](modifiers-reference.md), where every modifier has its values and looks. [Every kind](modifiers.md#every-kind) says what each one feels like and when to use it.

**Finish** has one use: Pawscript does not guess an ending on a shot under it.

Three pairs are easy to mix up:

- **Bumping** keeps the knot out, and **Knotting** takes it in and out on every stroke.
- **Knotting** is for many knots in a row. For a knot that goes in once and stays, use a **Tie**.
- **Smooth** removes wobble inside a stroke, and **Speed limit** slows the strokes that are too fast.

## Moments

A moment lies on one frame. Step to the frame with the arrow keys before adding it, because it goes where the playhead is.

| Moment | What it means | What it changes | Often confused with |
|---|---|---|---|
| **Tie** | A knot goes in on this frame | The strokes stay held deep until the next **Untie** or **Knotting**, or the end of the action | **Knotting** |
| **Untie** | A knot comes out on this frame | Ends the hold of a **Tie** | **Pull out**, for a slow pull |
| **Spurt** (`U`) | One shot of cum on its frame | A few quick kicks, shaped by the **Orgasm** over it | **Orgasm**, the stretch around the spurts |
| **Throb** | One pulse of the penis | One pulse, shaped by the **Throbbing** over it | **Throbbing**, for a steady beat |
| **Wink** | One clench of a hole | One pulse, shaped by the **Winking** over it | **Winking**, for a steady beat |

[![The playhead steps to each spurt, and a diamond appears on its frame when the key is pressed](img/loop-moments.webp)](img/loop-moments.mp4)

## Shot tags

> **Reference**  
> Row: **Shots**  
> Menu: right-click a shot  
> Key: `Shift+A`, for **Camera** and **Cutaway**  

A shot tag says something about the picture and holds for the whole shot. [What a shot is](timeline.md#what-a-shot-is) tells how to set them.

| Tag | What it means | What it changes |
|---|---|---|
| **Static** | The camera holds still | Nothing. There is no camera movement to take out |
| **Moving** | The camera pans, zooms or shakes | Fusion track takes the movement out |
| **Turntable** | The camera circles the action | Fusion track keeps the movement in |
| **POV top**, **POV bottom** | Seen through the eyes of the Top or the Bottom | The movement of the picture counts as part of the act, and it is not taken out |
| **Rides the stroke** | The camera moves with the stroke | The same. The movement of the camera can be the stroke |
| **Bridged** | A cutaway | Not tracked. The strokes around it go on through it |
| **Tracked** | A cutaway that shows the rhythm | Tracked for the turn times. The depth comes from around it |
| **Intro** | Before the first action | Not tracked. Holds still at the top |
| **Outro** | After the action, nobody in frame | Not tracked. Eases to the top |
| **After** | After the action, bodies in frame | Not tracked. Slow strokes fade out |
| **X-ray view** | A cross-section | The part of the shaft that is visible is read as the part inside |
| **Side**, **Rear**, **Front**, **Top** | The angle of the view | Used for the other axes, such as roll and sway. On a **Front** or **Rear** view, the size of the shaft can also show the depth |

The first six are the [camera types](timeline.md#camera-types), and a shot has one of them. **Rides the stroke** and **Moving** are opposites: with **Moving**, a stroke that the camera makes can be taken out.

## Next

- [Acts and how to script them](acts.md): what to paint and what usually goes wrong.
- [The timeline](timeline.md): how to add, move and select these marks.
- [Modifiers](modifiers.md): when a modifier helps, with worked examples.
