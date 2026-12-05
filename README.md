# Where Am I

Where Am I helps attendees at CHI 2027 in Pittsburgh find their way in the David L. Lawrence Convention Center. You tell it where you are, with a photo, a landmark you can see or the session you just left. Then it shows the way to a room, your next talk, a friend or a quiet place, on the map, by voice and by touch.

Live demo: https://touching-space.github.io/where-am-i/

![Concept](docs/concept.png)

## Views

| View | Use |
|---|---|
| Find your way | A chat assistant finds where you are and draws the route on the floor plans, with turn-by-turn steps and elevator rides between floors. |
| Learn the building | Move a finger or the mouse over a floor; each place says its name, and resting on it gives its size, seats and session. |
| Walk through | A 3D model of each floor; the camera walks the current route at eye level, across floors. |
| Braille map | A 3D-printable tactile map of each floor and the streets around the venue, with braille keys and a legend. |
| Edit map | Drag, rewrite and check braille labels on the plan or the 3D model, then download the edited STL. |

The assistant's replies are scripted examples. Locations, routes, distances and printable maps are computed from the floor plans.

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
| Voice | Recorded with OpenAI text-to-speech (`web/voice`) |
| Photo at Allegheny Overlook | Douglas Muth, CC BY-SA 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Anthrocon_Art_Show_Location_(53881584509).jpg) |
| Photo at Concourse A | Douglas Muth, CC BY-SA 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Concourse_A_(53880350077).jpg) |
| Photo at Room 404 | Piotrus, CC BY-SA 3.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Meeting_Room_404.JPG) |
| Photo at Tenth Street water feature | daveynin, CC BY 2.0, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Tenth_Street_Water_Feature_(14421141833).jpg) |

Code: MIT licence (`LICENSE`).
