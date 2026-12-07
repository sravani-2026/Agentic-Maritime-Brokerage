const PORT_DISPLAY_NAMES = {
  "Antwerp-Bruges": "Antwerp-Bruges (Belgium)",
  Busan: "Busan (South Korea)",
  Chennai: "Chennai (India)",
  Guangzhou: "Guangzhou (China)",
  Hamburg: "Hamburg (Germany)",
  "Hong Kong": "Hong Kong (China)",
  "Jebel Ali": "Jebel Ali (Dubai, UAE)",
  Kandla: "Kandla (Gujarat, India)",
  Kaohsiung: "Kaohsiung (Taiwan)",
  Kochi: "Kochi (India)",
  Kolkata: "Kolkata (India)",
  "Long Beach": "Long Beach (California, USA)",
  "Los Angeles": "Los Angeles (USA)",
  Mundra: "Mundra (Gujarat, India)",
  "Nhava Sheva": "Nhava Sheva (Mumbai, India)",
  "Ningbo-Zhoushan": "Ningbo-Zhoushan (China)",
  "Port Klang": "Port Klang (Malaysia)",
  Rotterdam: "Rotterdam (Netherlands)",
  Shanghai: "Shanghai (China)",
  Shenzhen: "Shenzhen (China)",
  Singapore: "Singapore (Singapore)",
  Tokyo: "Tokyo (Japan)",
  Tuticorin: "Tuticorin (Tamil Nadu, India)",
  Visakhapatnam: "Visakhapatnam (India)",
  Yokohama: "Yokohama (Japan)"
};

export function formatPortName(portName) {
  return PORT_DISPLAY_NAMES[portName] || portName;
}
