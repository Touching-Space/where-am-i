# Where Am I: the idea on one page

## You focus on the conference. Where Am I finds the way.

A conference hands each attendee a programme, a room list and a floor plan. Today the attendee does the work of using them: searching the programme for the next talk, looking up its room, finding the room on the floor plan, comparing the plan with the hallway in front of them, and remembering all of it until the next break.

With Where Am I, the attendee says what they want and the app does that work. A request can be point to point ("I just left Student Design Competition Session 1; take me to Malleable and Adaptive Interface Papers") or a photo of a hallway with no sign. It can also be loose, such as "a talk on haptics". The app finds the sessions in the programme, places them on the floor plan and shows the route.

## Use cases

| Situation | The attendee says or sends | The app returns |
|---|---|---|
| Between talks | The talk they just left and the one they want next | Both rooms on the map, the route, turn-by-turn steps, the elevator ride, a 3D walk |
| In a hallway with no sign | A photo, or "a long window over the river, and a big hall one floor below me" | The matching place; one question when two places fit |
| A topic, not a title | "A talk on haptics" | The soonest matching session in the programme, its room and the route |
| Everyday needs | The nearest restroom, a colleague who shares their location, a quiet place outside | The place and the route |
| Before the trip, by touch | A finger moved over a tablet or laptop | The name of each place under the finger, at fixed positions; 3D-printable braille maps |
| Organisers and map makers | Braille labels placed and edited on the plan or the 3D model | An edited file ready to print |

## Established names for the idea

| Part of the idea | Name in the field | Source |
|---|---|---|
| The attendee states the outcome; the system works out the steps | Intent-based outcome specification, the third user-interface paradigm after batch processing and command-based interaction (command lines and graphical interfaces both belong to the command-based paradigm) | Jakob Nielsen, "AI: First New UI Paradigm in 60 Years", Nielsen Norman Group, 2023. https://www.nngroup.com/articles/ai-paradigm/ |
| Searching, comparing and reading the programme and the plan cost time and effort | Information foraging | Pirolli and Card, "Information Foraging", Psychological Review, 1999 |
| Remembering rooms and floors is handed to the app | Cognitive offloading | Risko and Gilbert, "Cognitive Offloading", Trends in Cognitive Sciences, 2016 |
| The app retrieves information from what the person is doing | Just-in-time information retrieval | Rhodes and Maes, "Just-in-time information retrieval agents", IBM Systems Journal 39(3-4), 2000, doi 10.1147/sj.393.0685 |
| The app acts on the request and asks one question when unsure | Mixed-initiative interfaces | Horvitz, "Principles of Mixed-Initiative User Interfaces", CHI 1999 |
| People do ongoing work to match instructions and maps to the world | Instructed action | Brown and Laurier, "The Normal Natural Troubles of Driving with GPS", CHI 2012, doi 10.1145/2207676.2208285 |
| Recommending talks to attendees | Conference talk recommendation | Conference Navigator, Brusilovsky, Parra and colleagues, University of Pittsburgh (2005 onward) |
| Locating a person from a description | Localization from language | WAY, "Where Are You? Localization from Embodied Dialog"; Pate and Wong, RO-MAN 2023 |

Where Am I joins these pieces at one venue: the programme, the floor plan and the person's words or photo go in, and a place and a route come out.

## In this prototype

The replies to photos and descriptions are scripted examples of what a vision-language model would return. Requests by topic are matched against session titles in the sample programme. Locations, routes, the 3D walk and the printable maps are computed from the floor plans of the David L. Lawrence Convention Center. The touch map comes from an audio-tactile map our team built and studied with blind and low-vision participants.
