"""Hand-traced geometry of the David L. Lawrence Convention Center (Pittsburgh),
the CHI 2027 venue.

Source: the venue's own 2023 floor plan booklet
  https://s3.amazonaws.com/pburgh-dlcc/Uploaded/2023-DLCC-Floorplans.pdf
  (local copy: ../sources/floorplans/2023-DLCC-Floorplans.pdf)
Coordinates are pixels in the rendered pages (Level 3 and 4 at 110 dpi,
Level 1 and 2 at 70 dpi). Every room number, name, area and seat count below
is copied from the booklet's tables; the shapes are simplified rectangles and
quadrilaterals traced by eye, so positions are approximate.

The Allegheny River is at the top of every plan (river side); the city side
(Penn Avenue direction) is at the bottom. Hall A is at the right end, Hall C
(and Hall E on Level 1) at the left end.
"""


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


# kind: room | lecture | ballroom | hall | public | terrace | below | service | street | facility
# stage: 1 = main areas, 2 = rooms, 3 = facilities (restrooms, elevators)

LEVEL3 = {
    "id": "L3",
    "name": "Level Three",
    "short": "Level 3",
    "frame": [1283, 1015],
    "crop": [80, 100, 1185, 965],
    "ft_per_px": 0.99,
    "summary": (
        "Level Three is the meeting-room floor. The Allegheny River is at the top. "
        "A long concourse runs along the river side, with rooms 323 to 338 off it. "
        "The exhibit halls are one floor below, filling the middle. "
        "A pedestrian walkway crosses the middle from the river concourse down to the Regional Gallery. "
        "Along the city side at the bottom, a corridor passes rooms 301 to 322. "
        "The Spirit of Pittsburgh Ballroom is at the bottom right, and the elevator to the Westin Hotel is at its top left corner."
    ),
    "areas": [
        # main public areas (stage 1)
        {"name": "River Concourse", "kind": "public", "stage": 1,
         "poly": [[165, 237], [995, 123], [995, 153], [165, 266]],
         "desc": "the long public corridor along the river side"},
        {"name": "River View Terrace", "kind": "terrace", "stage": 1,
         "poly": [[230, 210], [870, 122], [870, 140], [230, 228]],
         "desc": "outdoor terrace facing the Allegheny River"},
        {"name": "Allegheny Overlook", "kind": "public", "stage": 1,
         "poly": [[100, 245], [165, 237], [165, 345], [100, 345]], "sqft": 3815,
         "desc": "lounge at the river-side west corner"},
        {"name": "Pedestrian Walkway", "kind": "public", "stage": 1,
         "poly": rect(632, 280, 660, 600),
         "desc": "crosses the building from the river concourse to the Regional Gallery"},
        {"name": "Hall C, one floor below", "kind": "below", "stage": 1,
         "poly": [[135, 352], [318, 328], [318, 570], [135, 570]],
         "desc": "exhibit hall C is on Level 2, under this space"},
        {"name": "Hall B, one floor below", "kind": "below", "stage": 1,
         "poly": [[338, 345], [628, 305], [628, 570], [338, 570]],
         "desc": "exhibit hall B is on Level 2, under this space"},
        {"name": "Hall A, one floor below", "kind": "below", "stage": 1,
         "poly": [[660, 300], [980, 258], [980, 570], [660, 570]],
         "desc": "exhibit hall A is on Level 2, under this space"},
        {"name": "City-side Corridor", "kind": "public", "stage": 1,
         "poly": rect(100, 657, 1000, 683),
         "desc": "the public corridor along the city side, in front of rooms 301 to 322"},
        {"name": "Regional Gallery", "kind": "public", "stage": 1,
         "poly": rect(620, 600, 675, 657), "sqft": 4503,
         "desc": "gallery in the middle of the city side, where the pedestrian walkway arrives"},
        {"name": "South Terrace", "kind": "terrace", "stage": 1,
         "poly": rect(100, 685, 490, 745), "sqft": 3192,
         "desc": "green-roof terrace on the city side, west half"},
        {"name": "West Atrium", "kind": "public", "stage": 1,
         "poly": rect(555, 683, 610, 745), "sqft": 5069,
         "desc": "atrium with escalators, west of the centre terrace"},
        {"name": "Centre Terrace", "kind": "terrace", "stage": 1,
         "poly": rect(610, 695, 683, 775),
         "desc": "small terrace between the two atria"},
        {"name": "East Atrium", "kind": "public", "stage": 1,
         "poly": rect(683, 683, 750, 745), "sqft": 5069,
         "desc": "atrium with escalators, east of the centre terrace"},
        {"name": "Ballroom Gallery", "kind": "public", "stage": 1,
         "poly": rect(800, 683, 1005, 748), "sqft": 10253,
         "desc": "foyer in front of the ballroom"},
        {"name": "Green Room", "kind": "room", "stage": 2,
         "poly": rect(1005, 700, 1045, 748),
         "desc": "speaker green room next to the ballroom"},
        {"name": "Spirit of Pittsburgh Ballroom A", "kind": "ballroom", "stage": 1,
         "poly": rect(933, 750, 1048, 915), "sqft": 15660, "seats": 1604,
         "desc": "east half of the ballroom"},
        {"name": "Spirit of Pittsburgh Ballroom B", "kind": "ballroom", "stage": 1,
         "poly": rect(818, 750, 933, 832), "sqft": 7776, "seats": 846,
         "desc": "north-west quarter of the ballroom"},
        {"name": "Spirit of Pittsburgh Ballroom C", "kind": "ballroom", "stage": 1,
         "poly": rect(818, 832, 933, 915), "sqft": 7776, "seats": 846,
         "desc": "south-west quarter of the ballroom"},
    ],
    "rooms": {
        # river side, rooms below the concourse. [x0, x1, y0, y1, sqft, theater seats]
        "323": [197, 230, 262, 320, 1637, 170], "324": [230, 262, 255, 312, 1527, 170],
        "325": [262, 295, 250, 310, 1638, 170], "326": [358, 391, 236, 296, 1524, 170],
        "327": [391, 423, 232, 292, 1631, 170], "328": [423, 456, 228, 288, 1519, 170],
        "329": [456, 487, 224, 284, 1649, 170], "330": [487, 518, 218, 278, 1516, 170],
        "331": [773, 805, 214, 240, 740, 61], "332": [787, 805, 186, 214, 418, 25],
        "333": [805, 838, 176, 232, 1555, 140], "334": [838, 870, 172, 228, 1640, 140],
        "335": [870, 902, 166, 222, 1518, 140], "336": [902, 934, 162, 218, 1641, 140],
        "337": [965, 995, 157, 185, 378, 25], "338": [965, 995, 185, 214, 815, 64],
        # city side
        "322": [145, 168, 572, 593, 492, 43],
        "321": [198, 231, 595, 655, 1574, 170], "320": [231, 264, 595, 655, 1545, 170],
        "319": [264, 296, 595, 655, 1600, 170],
        "318": [359, 391, 595, 655, 1563, 170], "317": [391, 424, 595, 655, 1571, 170],
        "316": [424, 457, 595, 655, 1566, 170], "315": [457, 489, 595, 655, 1568, 170],
        "312": [489, 520, 598, 617, 737, 64], "314": [489, 504, 617, 655, 369, 25],
        "313": [504, 520, 617, 655, 369, 25],
        "309": [545, 618, 570, 598, 1553, 161], "311": [555, 585, 608, 655, 1045, 103],
        "310": [585, 617, 608, 655, 1026, 103],
        "308": [675, 748, 570, 598, 1549, 146], "307": [675, 707, 608, 655, 1030, 109],
        "306": [707, 740, 608, 655, 1043, 109],
        "305": [772, 804, 595, 657, 1565, 170], "304": [804, 836, 595, 657, 1589, 170],
        "303": [836, 869, 595, 657, 1579, 170], "302": [869, 901, 595, 657, 1594, 170],
        "301": [901, 934, 595, 657, 1566, 170],
    },
    "facilities": [
        ("Restrooms", "restroom", 152, 312), ("Restrooms", "restroom", 563, 243),
        ("Restrooms", "restroom", 729, 197), ("Restrooms", "restroom", 152, 640),
        ("Restrooms", "restroom", 510, 705), ("Restrooms", "restroom", 762, 733),
        ("Restrooms", "restroom", 1010, 672),
        ("Elevator", "elevator", 647, 240), ("Elevator", "elevator", 540, 275),
        ("Elevator", "elevator", 752, 243), ("Elevator", "elevator", 541, 653),
        ("Elevator", "elevator", 750, 653),
        ("Elevator to the Westin Hotel", "elevator", 810, 752),
    ],
    "blocks": [  # groups for the tactile print: letter, label, rooms in order
        ("a", "rooms 323 to 325", ["323", "324", "325"]),
        ("b", "rooms 326 to 330", ["326", "327", "328", "329", "330"]),
        ("c", "rooms 331 to 338", ["331", "332", "333", "334", "335", "336", "337", "338"]),
        ("d", "rooms 319 to 322", ["322", "321", "320", "319"]),
        ("e", "rooms 312 to 318", ["318", "317", "316", "315", "312", "314", "313"]),
        ("f", "rooms 309 to 311", ["309", "311", "310"]),
        ("g", "rooms 306 to 308", ["308", "307", "306"]),
        ("h", "rooms 301 to 305", ["305", "304", "303", "302", "301"]),
    ],
}

LEVEL4 = {
    "id": "L4",
    "name": "Level Four",
    "short": "Level 4",
    "frame": [1283, 1015],
    "crop": [95, 95, 1195, 965],
    "ft_per_px": 0.93,
    "summary": (
        "Level Four sits on the roof of the exhibit halls. The Allegheny River is at the top. "
        "The Rooftop Boulevard runs up the middle, from the city side to the Rooftop Terrace on the river side. "
        "All meeting rooms are in one row along the city side at the bottom: rooms 408 to 415 on the west half, "
        "rooms 401 to 405 on the east half, and the two lecture rooms, 407 and 406, on either side of the boulevard. "
        "The Garrison Overlook is at the bottom left corner."
    ),
    "areas": [
        {"name": "Rooftop Terrace", "kind": "terrace", "stage": 1,
         "poly": [[565, 148], [755, 128], [1010, 112], [1010, 157], [565, 175]],
         "desc": "event terrace on the roof, river side"},
        {"name": "Rooftop Boulevard", "kind": "public", "stage": 1,
         "poly": rect(640, 200, 680, 575),
         "desc": "open walkway up the middle of the roof"},
        {"name": "Roof, west", "kind": "below", "stage": 1,
         "poly": [[112, 272], [638, 210], [638, 575], [112, 575]],
         "desc": "roof over halls B and C, no access"},
        {"name": "Roof, east", "kind": "below", "stage": 1,
         "poly": [[682, 200], [1010, 160], [1010, 575], [682, 575]],
         "desc": "roof over hall A, no access"},
        {"name": "City-side Corridor", "kind": "public", "stage": 1,
         "poly": rect(112, 660, 1012, 680),
         "desc": "public corridor in front of all Level 4 rooms"},
        {"name": "Garrison Overlook", "kind": "public", "stage": 1,
         "poly": rect(112, 575, 182, 680), "sqft": 5880,
         "desc": "lounge at the west end of the corridor"},
        {"name": "Terrace, west", "kind": "terrace", "stage": 1,
         "poly": rect(112, 680, 505, 698), "desc": "terrace along the west half"},
        {"name": "Terrace, east", "kind": "terrace", "stage": 1,
         "poly": rect(818, 680, 1012, 698), "desc": "terrace along the east half"},
        {"name": "West Atrium, open to below", "kind": "below", "stage": 1,
         "poly": rect(562, 680, 622, 750), "desc": "you can look down into the West Atrium"},
        {"name": "East Atrium, open to below", "kind": "below", "stage": 1,
         "poly": rect(697, 680, 757, 750), "desc": "you can look down into the East Atrium"},
        {"name": "Lecture Room 407", "kind": "lecture", "stage": 1,
         "poly": rect(566, 575, 630, 660), "sqft": 3616, "seats": 250,
         "desc": "tiered lecture room, west of the boulevard"},
        {"name": "Lecture Room 406", "kind": "lecture", "stage": 1,
         "poly": rect(690, 575, 754, 660), "sqft": 3395, "seats": 250,
         "desc": "tiered lecture room, east of the boulevard"},
    ],
    "rooms": {
        "415": [211, 243, 600, 660, 1572, 140], "414": [243, 276, 600, 660, 1580, 140],
        "413": [276, 308, 600, 660, 1564, 140], "412": [372, 404, 600, 660, 1569, 140],
        "411": [404, 437, 600, 660, 1564, 140], "410": [437, 470, 600, 660, 1571, 140],
        "409": [470, 502, 600, 660, 1604, 140], "408": [502, 534, 600, 660, 1550, 140],
        "405": [787, 819, 600, 660, 1567, 140], "404": [819, 851, 600, 660, 1589, 140],
        "403": [851, 884, 600, 660, 1565, 140], "402": [884, 916, 600, 660, 1570, 140],
        "401": [916, 948, 600, 660, 1565, 140],
    },
    "facilities": [
        ("Restrooms", "restroom", 522, 736), ("Restrooms", "restroom", 777, 736),
        ("Elevator", "elevator", 555, 657), ("Elevator", "elevator", 765, 657),
        ("Elevator", "elevator", 660, 243),
    ],
    "blocks": [
        ("a", "rooms 413 to 415", ["415", "414", "413"]),
        ("b", "rooms 408 to 412", ["412", "411", "410", "409", "408"]),
        ("c", "rooms 401 to 405", ["405", "404", "403", "402", "401"]),
    ],
}

LEVEL2 = {
    "id": "L2",
    "name": "Level Two",
    "short": "Level 2",
    "frame": [820, 642],
    "crop": [110, 115, 730, 530],
    "ft_per_px": 1.48,
    "summary": (
        "Level Two is the exhibit level. The Allegheny River is at the top. "
        "Three exhibit halls fill the floor from left to right: Hall C, Hall B and Hall A, the largest. "
        "Concourses C, B and A run along the river side above them, with the escalators and elevators in Concourse B. "
        "The loading dock is along the city side at the bottom."
    ),
    "areas": [
        {"name": "Exhibit Hall C", "kind": "hall", "stage": 1,
         "poly": [[153, 252], [273, 240], [273, 415], [153, 415]], "sqft": 45100,
         "desc": "smallest of the three exhibit halls, at the west end"},
        {"name": "Exhibit Hall B", "kind": "hall", "stage": 1,
         "poly": [[273, 240], [475, 214], [475, 418], [273, 418]], "sqft": 82450,
         "desc": "middle exhibit hall"},
        {"name": "Exhibit Hall A", "kind": "hall", "stage": 1,
         "poly": [[475, 214], [717, 186], [717, 420], [475, 420]], "sqft": 109000,
         "desc": "largest exhibit hall, at the east end"},
        {"name": "Concourse C", "kind": "public", "stage": 1,
         "poly": [[175, 228], [175, 190], [300, 172], [300, 236]], "sqft": 9695,
         "desc": "river-side concourse in front of Hall C"},
        {"name": "Concourse B", "kind": "public", "stage": 1,
         "poly": [[300, 172], [300, 236], [530, 208], [530, 142]], "sqft": 23930,
         "desc": "river-side concourse in front of Hall B, with escalators and elevators"},
        {"name": "Concourse A", "kind": "public", "stage": 1,
         "poly": [[530, 142], [530, 208], [665, 192], [665, 128]], "sqft": 20137,
         "desc": "river-side concourse in front of Hall A"},
        {"name": "Alcove C", "kind": "public", "stage": 1,
         "poly": rect(130, 222, 175, 262), "desc": "alcove at the west end of the concourse"},
        {"name": "Alcove A", "kind": "public", "stage": 1,
         "poly": rect(665, 150, 705, 188), "desc": "alcove at the east end of the concourse"},
        {"name": "Terrace, Concourse C", "kind": "terrace", "stage": 1,
         "poly": rect(255, 158, 292, 172), "desc": "small river terrace"},
        {"name": "Terrace, Concourse B", "kind": "terrace", "stage": 1,
         "poly": rect(420, 137, 460, 150), "desc": "small river terrace"},
        {"name": "Loading Dock and Loading Area", "kind": "service", "stage": 1,
         "poly": rect(153, 420, 717, 515), "desc": "staff and exhibitor loading, city side"},
        {"name": "Show Office C", "kind": "room", "stage": 2, "poly": rect(190, 214, 212, 228), "sqft": 380,
         "desc": "show office"},
        {"name": "Show Office B", "kind": "room", "stage": 2, "poly": rect(330, 196, 352, 210), "sqft": 572,
         "desc": "show office"},
        {"name": "Show Office A", "kind": "room", "stage": 2, "poly": rect(545, 166, 570, 180), "sqft": 598,
         "desc": "show office"},
    ],
    "rooms": {},
    "facilities": [
        ("Restrooms", "restroom", 233, 215), ("Restrooms", "restroom", 310, 200),
        ("Restrooms", "restroom", 612, 175), ("Restrooms", "restroom", 640, 172),
        ("Escalators and elevator", "elevator", 476, 198), ("Elevator", "elevator", 404, 222),
        ("Elevator", "elevator", 540, 206),
    ],
    "blocks": [],
}

LEVEL1 = {
    "id": "L1",
    "name": "Level One",
    "short": "Level 1",
    "frame": [820, 642],
    "crop": [110, 120, 720, 580],
    "ft_per_px": 1.65,
    "summary": (
        "Level One is street level. The Allegheny River is at the top, beyond Fort Duquesne Boulevard. "
        "Tenth Street runs through the building from top to bottom, with a water feature down its middle. "
        "West of Tenth Street are the West Lobby and exhibit halls E and D. "
        "East of Tenth Street are the East Lobby, the VisitPITTSBURGH information kiosk and the parking garage."
    ),
    "areas": [
        {"name": "West Lobby", "kind": "public", "stage": 1,
         "poly": [[235, 232], [235, 205], [300, 185], [380, 168], [380, 232]], "sqft": 10457,
         "desc": "main lobby on the west side of Tenth Street, with the information desk"},
        {"name": "Exhibit Hall E", "kind": "hall", "stage": 1,
         "poly": rect(153, 232, 262, 382), "sqft": 38097, "desc": "exhibit hall, west"},
        {"name": "Exhibit Hall D", "kind": "hall", "stage": 1,
         "poly": rect(262, 232, 370, 382), "sqft": 38109, "desc": "exhibit hall, next to Tenth Street"},
        {"name": "Tenth Street, northbound lanes", "kind": "street", "stage": 1,
         "poly": rect(374, 145, 396, 482), "desc": "street with drop-off on the west side"},
        {"name": "Tenth Street water feature", "kind": "terrace", "stage": 1,
         "poly": rect(398, 145, 432, 482), "desc": "water feature down the middle of Tenth Street"},
        {"name": "Tenth Street, southbound lanes", "kind": "street", "stage": 1,
         "poly": rect(434, 145, 456, 482), "desc": "street with drop-off on the east side"},
        {"name": "East Lobby", "kind": "public", "stage": 1,
         "poly": rect(458, 172, 522, 200), "desc": "lobby on the east side of Tenth Street"},
        {"name": "Administrative Offices", "kind": "service", "stage": 1,
         "poly": rect(522, 148, 612, 190), "desc": "venue offices"},
        {"name": "Convention Center Parking Garage", "kind": "service", "stage": 1,
         "poly": rect(460, 200, 625, 470), "desc": "garage, entrance on Tenth Street"},
        {"name": "Loading Area", "kind": "service", "stage": 1,
         "poly": rect(150, 385, 372, 480), "desc": "staff loading area"},
        {"name": "Show Office D", "kind": "room", "stage": 2, "poly": rect(250, 200, 270, 212), "sqft": 315,
         "desc": "show office"},
        {"name": "Show Office E", "kind": "room", "stage": 2, "poly": rect(222, 212, 242, 222), "sqft": 240,
         "desc": "show office"},
        {"name": "Board Room", "kind": "room", "stage": 2, "poly": rect(500, 160, 520, 175),
         "desc": "board room by the East Lobby"},
        {"name": "Information desk", "kind": "room", "stage": 2, "poly": rect(330, 221, 360, 232),
         "desc": "information desk in the West Lobby"},
        {"name": "VisitPITTSBURGH Information Kiosk", "kind": "room", "stage": 2,
         "poly": rect(478, 193, 520, 205), "desc": "city visitor information"},
    ],
    "rooms": {},
    "facilities": [
        ("Restrooms", "restroom", 310, 195), ("Restrooms", "restroom", 170, 365),
        ("Restrooms", "restroom", 340, 365), ("Restrooms", "restroom", 470, 158),
        ("Elevator", "elevator", 355, 182), ("Elevator", "elevator", 470, 225),
        ("Elevator", "elevator", 520, 470),
    ],
    "blocks": [],
}

LEVELS = [LEVEL1, LEVEL2, LEVEL3, LEVEL4]
