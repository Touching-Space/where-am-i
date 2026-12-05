# Where Am I: the idea on one page

## You focus on the conference. Where Am I finds the way.

Attendees at a conference are busy, yet they spend much of the day working out where they are, which room the next talk is in and how to get there. Each of these questions needs linking work: from a session in the program to its room, from the room to its place on the floor plan, and from the hallway in front of them to that plan. Where Am I does this linking for them, so attendees can keep their attention on the talks and people they came for. The attendee says where they are and where they are going, or shows a photo, and the app links it to the program, the rooms and the floor plans.

## Use cases

| Situation | The attendee says or sends | The app returns |
|---|---|---|
| Between talks | The talk they just left and the next session | Both rooms on the map, the route, turn-by-turn steps, the elevator ride, a 3D walk |
| In a hallway with no sign | A photo, or "a long window over the river, and a big hall one floor below me" | The matching place; one question when two places fit |
| A topic, not a title | "A talk on haptics" | The soonest matching session in the program, its room and the route |
| Everyday needs | The nearest restroom, a colleague who shares their location, a quiet place outside | The place and the route |
| Before the trip, by touch | A finger moved over a tablet or laptop | The name of each place under the finger, at fixed positions; 3D-printable braille maps |
| Organizers and map makers | Braille labels placed and edited on the plan or the 3D model | An edited file ready to print |

## Established names for the idea

| Part of the idea | Name in the field | Source |
|---|---|---|
| The attendee states the outcome; the system works out the steps | Intent-based outcome specification, the third user-interface paradigm after batch processing and command-based interaction (command lines and graphical interfaces both belong to the command-based paradigm) | Jakob Nielsen, "AI: First New UI Paradigm in 60 Years", Nielsen Norman Group, 2023. https://www.nngroup.com/articles/ai-paradigm/ |
| Searching, comparing and reading the program and the plan cost time and effort | Information foraging | Pirolli and Card, "Information Foraging", Psychological Review, 1999 |
| Remembering rooms and floors is handed to the app | Cognitive offloading | Risko and Gilbert, "Cognitive Offloading", Trends in Cognitive Sciences, 2016 |
| The app retrieves information from what the person is doing | Just-in-time information retrieval | Rhodes and Maes, "Just-in-time information retrieval agents", IBM Systems Journal 39(3-4), 2000, doi 10.1147/sj.393.0685 |
| The app acts on the request and asks one question when unsure | Mixed-initiative interfaces | Horvitz, "Principles of Mixed-Initiative User Interfaces", CHI 1999 |
| People do ongoing work to match instructions and maps to the world | Instructed action | Brown and Laurier, "The Normal Natural Troubles of Driving with GPS", CHI 2012, doi 10.1145/2207676.2208285 |
| Recommending talks to attendees | Conference talk recommendation | Conference Navigator, Brusilovsky, Parra and colleagues, University of Pittsburgh (2005 onward) |
| Locating a person from a description | Localization from language | WAY, "Where Are You? Localization from Embodied Dialog"; Pate and Wong, RO-MAN 2023 |

Where Am I combines these ideas for one venue: the program, the floor plan and the person's words or photo go in, and a place and a route come out.

## In this prototype

The sessions are sample data from the competition's synthetic sandbox program, because the CHI 2027 program is not yet published. Scripted: the replies to photos and descriptions, the colleague's shared place, the quiet place outside and "my next session". Computed: requests by topic, matched against session titles in that sample program. Locations, routes, the 3D walk and the printable maps are computed from the floor plans of the David L. Lawrence Convention Center.
