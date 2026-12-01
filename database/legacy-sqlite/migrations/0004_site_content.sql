CREATE TABLE `site_content` (
	`section` text NOT NULL,
	`position` integer NOT NULL,
	`payload` text NOT NULL,
	PRIMARY KEY(`section`, `position`),
	CONSTRAINT "valid_content_json" CHECK(json_valid("site_content"."payload"))
);

--> statement-breakpoint
INSERT INTO site_content(section,position,payload) VALUES
('store',0,'{"name":"30 L daypack","image":"daypack","price":2499,"category":"Trail gear","detail":"Room for layers, snacks and a water bottle."}'),
('store',1,'{"name":"Headlamp","image":"headlamp","price":899,"category":"Trail gear","detail":"Hands-free light for early starts and camp."}'),
('store',2,'{"name":"First-aid kit","image":"first-aid","price":649,"category":"Trail gear","detail":"A compact pouch for basic first-aid supplies."}'),
('store',3,'{"name":"Trekking poles","image":"poles","price":1799,"category":"Trail gear","detail":"Collapsible poles for uneven terrain."}'),
('store',4,'{"name":"Sleeping bag","image":"sleeping-bag","price":3299,"category":"Camping","detail":"Packs down into a compression sack."}'),
('store',5,'{"name":"Hiking tent","image":"tent","price":5999,"category":"Camping","detail":"A compact shelter for overnight trips."}'),
('community',0,'{"topic":"Trip invites","trail":"Hampta Pass","title":"Anyone up for a small group trek?","body":"I’m putting together a relaxed group and would love to meet others who prefer a steady pace.","image":"hampta"}'),
('community',1,'{"topic":"Trail notes","trail":"Valley of Flowers","title":"What I’d pack for a rainy trek","body":"A dry bag for spare layers and a separate pouch for wet gear made unpacking at camp easier.","image":"flowers"}'),
('community',2,'{"topic":"Gear questions","trail":"Kedarkantha","title":"What size pack do you take overnight?","body":"I’m comparing daypacks and larger packs. What worked for you once you added spare layers?","image":"kedarkantha"}'),
('groups',0,'"Hampta Pass · Weekend trekking group"'),
('groups',1,'"Kedarkantha · First-time trekkers"'),
('assistant',0,'["Day hike",["Water bottle","Rain layer","Headlamp"]]'),
('assistant',1,'["Overnight trek",["Sleeping bag","Warm layers","Headlamp"]]'),
('conditions',0,'["Weather","Cloudy"]'),
('conditions',1,'["Trail surface","Muddy after rain"]'),
('conditions',2,'["Mobile signal","Limited beyond the trailhead"]');
