# Where Am I

You focus on the conference. Where Am I finds the way.

A conference programme, room list and floor plan are a lot to search, compare and keep track of. With Where Am I, the attendee says what they want, from "my next session" or "a talk on haptics" to a photo of a hallway with no sign, and the app does the looking up. Attendees describe their situation the way they think of it: a photo of what is in front of them, the talk they just left, the talk they want next, the nearest restroom. Reading the floor plan, finding the room number and matching the map to the hallway are the app's work. It shows the way on the map, in 3D and on a printable braille map. The prototype covers CHI 2027 at the David L. Lawrence Convention Center, Pittsburgh.

The idea on one page, with use cases and the established names for it: [docs/IDEA.md](docs/IDEA.md).

Live demo: https://touching-space.github.io/where-am-i/

![Concept](docs/concept.png)

## Who gets lost, and where

- An attendee stands in a long hallway with no room sign in view.
- An attendee has just left one talk, and the next one is "somewhere upstairs".
- A blind attendee wants to learn the layout of the building before the trip.

The building is large, the floors look alike, and it is easy to get lost between sessions.

## The idea: from words to places

The attendee speaks in terms of what they are doing: a photo of what is in front of them, the talk they just left, the talk they want next, the nearest restroom. Matching that to rooms, floors and the map is the app's job. Where Am I turns what the attendee says into two points on the floor plan. The first point comes from clues about where they are: a photo, what they see, the talk they just left, the room they stand next to. The second comes from the name of what they want to reach: a room, a session, a colleague, a kind of place. A route connects the two.

## Why this is possible now

Current vision-language models can describe a photo of a hallway in plain words: a window over the river, a ballroom entrance, a terrace one floor below. A venue's floor plans and programme name the same places, so a route can start from a description and end at a session name.

## Inputs and outputs

| Step | The attendee gives | The app returns |
|---|---|---|
| Where I am | A photo of the scene, even with no sign in it | The matching place, for example "Allegheny Overlook, Level 3" |
| | What they see: "a long window over the river, and a big hall one floor below me" | The candidate places, then one question to tell them apart: "Is there an outdoor terrace through the window?" |
| | The session they just left: "Student Design Competition Session 1" | The session's room: room 312, Level 3 |
| | The room they stand next to: "room 323" | That room on the map |
| Where to go | A room: "room 405" | Route to room 405, Level 4 |
| | "Nearest restroom" | Route to the closest restroom |
| | "My next session" | "Malleable and Adaptive Interface Papers, room 401, Level 4", and the route |
| | A colleague who shares their location | Their last shared place and the route |
| | "Somewhere quiet outside" | The South Terrace, which has no session on it |
| The way there | | A blue route on the floor plan, turn-by-turn steps with elevator rides, a 3D walk at eye level, and a printable braille map |

## Before and after

| Who | Before | After |
|---|---|---|
| Attendee | A hallway photo and the question "Where is my next session?" | Their position on the floor plan, the session's room, and a route across two floors |
| Blind or low-vision attendee | A printed floor plan they cannot read | A touch map that says each place's name under the finger, and a 3D-printed braille map of each floor |
| Map maker or organiser | A floor plan | Braille labels placed, rewritten and checked for overlaps on the plan or on the 3D model, and an STL file ready to print |

## Views

| View | Use |
|---|---|
| Find your way | The assistant finds where you are and where you want to go, then draws the route with turn-by-turn steps. |
| Learn the building | Move a finger or the mouse over a floor. Each place says its name. |
| Walk through | A 3D model of each floor. The camera walks the current route at eye level, across floors. |
| Braille map | A 3D-printable tactile map of each floor and the streets around the venue, with braille labels and a legend. |
| Edit map | Drag, rewrite and check braille labels on the plan or the 3D model, then download the edited STL. |

## Functional and scripted

The replies to photos and descriptions are scripted examples of what a vision-language model would return. Locations, routes, distances, the 3D walk, the printable maps and the braille editor are computed from the floor plans. The next version sends the photo or the description to a vision-language model together with the floor plan and asks which place matches.

The touch interaction comes from an audio-tactile map our team built and studied with blind and low-vision participants planning trips.

## Run

Serve the repository folder with any static server and open `web/`:

```
python3 -m http.server
# http://localhost:8000/web/
```

## Build

```
uv run python build/build_venue.py   # web/data/venue.json
uv run python build/build_print.py   # web/print: STL files, legends, previews
```

`build_venue.py` reads the competition's sandbox programme from `sources/programme/sandbox.json`, which is not in the repository.

## Data and credits

| Data | Source |
|---|---|
| Streets and buildings around the venue | OpenStreetMap contributors (ODbL) |
| Levels 1 to 4 | Redrawn from the venue's 2023 floor plan booklet ([PDF](https://s3.amazonaws.com/pburgh-dlcc/Uploaded/2023-DLCC-Floorplans.pdf)); room numbers, areas and seats from its tables |
| Sessions | The competition's synthetic sandbox programme (CC BY-NC-SA 4.0), assigned to rooms by number |
| Photo at Allegheny Overlook | Douglas Muth, CC BY-SA 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Anthrocon_Art_Show_Location_(53881584509).jpg) |
| Photo at Concourse A | Douglas Muth, CC BY-SA 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Concourse_A_(53880350077).jpg) |
| Photo at Room 404 | Piotrus, CC BY-SA 3.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Meeting_Room_404.JPG) |
| Photo at Tenth Street water feature | daveynin, CC BY 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tenth_Street_Water_Feature_(14421141833).jpg) |

Code: MIT licence (`LICENSE`).
