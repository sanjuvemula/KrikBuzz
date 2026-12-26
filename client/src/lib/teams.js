// Each team's short name and colour. All four are bright enough for dark text on top, and
// far enough apart to tell any two teams from each other on the chart.
const TEAMS = {
  'Mumbai Monsoons': { short: 'MUM', colour: '#4da3ff' },
  'Chennai Cyclones': { short: 'CHE', colour: '#ffd23f' },
  'Delhi Dynamos': { short: 'DEL', colour: '#ff7ab0' },
  'Hyderabad Hawks': { short: 'HYD', colour: '#35d0a0' },
};

export const teamLook = (name) => TEAMS[name] ?? { short: name.slice(0, 3).toUpperCase(), colour: '#a9b6d3' };
