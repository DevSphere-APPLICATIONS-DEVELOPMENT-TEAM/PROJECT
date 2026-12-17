export type VirtualStop = {
  code: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
};

// Optional manually curated campus entrances (e.g. faculty/library drop-offs).
export const MANUAL_STOPS: VirtualStop[] = [];

// Real OpenStreetMap highway=bus_stop nodes around UTM Skudai (1.5581, 103.6382).
export const AUTO_BUS_STOPS: VirtualStop[] = [
  { code: "OSM-4718308439", name: "Padang UTM Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5578706, lng: 103.6401231 },
  { code: "OSM-13710334948", name: "E01 Bus Stop", area: "Jalan Amal · Bus stop", lat: 1.5597862, lng: 103.6402175 },
  { code: "OSM-14159741605", name: "D05 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5615835, lng: 103.6379239 },
  { code: "OSM-13710334947", name: "D06 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5610613, lng: 103.6394096 },
  { code: "OSM-3067842529", name: "D01 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5612454, lng: 103.6365864 },
  { code: "OSM-13710334949", name: "S40 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5568694, lng: 103.6425248 },
  { code: "OSM-6432229620", name: "KRP G11 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5593493, lng: 103.6328481 },
  { code: "OSM-13710334946", name: "KRP G21 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5578705, lng: 103.6293257 },
  { code: "OSM-4717835982", name: "H14 KTF Bus Stop", area: "Jalan Meranti · Bus stop", lat: 1.5587795, lng: 103.6308321 },
  { code: "OSM-13710334950", name: "Dewan KTC Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5551599, lng: 103.6447401 },
  { code: "OSM-13710334951", name: "S15 Bus Stop", area: "Jalan Kempas 2 · Bus stop", lat: 1.5550129, lng: 103.6442433 },
  { code: "OSM-13710334952", name: "S47 Bus Stop", area: "Jalan Kempas 2 · Bus stop", lat: 1.5546513, lng: 103.6486831 },
  { code: "OSM-13710334944", name: "PKU Bus Stop", area: "Jalan Meranti · Bus stop", lat: 1.5587003, lng: 103.6277153 },
  { code: "OSM-13710334945", name: "Tasik Desa Bakti Bus Stop", area: "Jalan Meranti · Bus stop", lat: 1.5583483, lng: 103.6277393 },
  { code: "OSM-4749026035", name: "K9 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5586992, lng: 103.6493085 },
  { code: "OSM-2174682927", name: "Bus Stop U5", area: "Jalan Iman · Bus stop", lat: 1.5585525, lng: 103.6466634 },
  { code: "OSM-4717835984", name: "Bus Stop 5", area: "Jalan Iman · Bus stop", lat: 1.5612804, lng: 103.6325222 },
  { code: "OSM-4717835979", name: "Bus Stop 6", area: "Jalan Iman · Bus stop", lat: 1.5612065, lng: 103.6325274 },
  { code: "OSM-4718302369", name: "Bus Station 7", area: "Jalan Iman · Bus stop", lat: 1.5601793, lng: 103.6298505 },
  { code: "OSM-4718305270", name: "Bus Station 8", area: "Jalan Cengal · Bus stop", lat: 1.5637645, lng: 103.6274528 },
  { code: "OSM-4718307269", name: "Bus Station 9", area: "Jalan Cengal · Bus stop", lat: 1.5647774, lng: 103.6279543 },
  { code: "OSM-4718358355", name: "Bus Station 12", area: "Lingkaran Ilmu UTM · Bus stop", lat: 1.5628063, lng: 103.6386903 },
  { code: "OSM-14158085004", name: "K10 KDSE Bus Stop", area: "Jalan Meranti · Bus stop", lat: 1.5666358, lng: 103.6269652 },
  { code: "OSM-11999437295", name: "K11 KDSE Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5680189, lng: 103.6244567 },
  { code: "OSM-13710334961", name: "T05 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5634776, lng: 103.6528204 },
  { code: "OSM-11999437296", name: "T02 Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.5644435, lng: 103.6534229 },
  { code: "OSM-13710334955", name: "T06 Outskirts Bus Stop Opp", area: "Jalan Iman · Bus stop", lat: 1.5628775, lng: 103.6549513 },
  { code: "OSM-13710334940", name: "KLG Bus Stop", area: "Jalan Iman · Bus stop", lat: 1.572566, lng: 103.6208379 },
];

export const VIRTUAL_STOPS: VirtualStop[] = [...MANUAL_STOPS, ...AUTO_BUS_STOPS];
