// Invented teams and players. The last five in each list are the bowlers.
export const TEAMS = [
  {
    name: 'Mumbai Monsoons', short: 'MUM',
    players: ['Arnav Kelkar', 'Dhruv Satam', 'Zubin Irani', 'Rohan Gawde', 'Kabir Mhatre', 'Neil Pinto',
      'Omkar Bhosle', 'Farhan Shaikh', 'Yash Tandel', 'Vikrant Jadhavrao', 'Sahil Koli'],
  },
  {
    name: 'Chennai Cyclones', short: 'CHE',
    players: ['Karthik Elango', 'Surya Manickam', 'Aravind Selvam', 'Dinesh Pandiyan', 'Joel Mathews', 'Hari Venkat',
      'Prabhu Nallasamy', 'Imran Basha', 'Gokul Thangaraj', 'Saravanan Muthu', 'Vetri Arasu'],
  },
  {
    name: 'Delhi Dynamos', short: 'DEL',
    players: ['Aarav Khurana', 'Ishaan Bedi', 'Manav Sethi', 'Tejas Rawal', 'Gurnoor Brar', 'Lakshay Dabas',
      'Nitin Tokas', 'Ayaan Qureshi', 'Parth Solanki', 'Harkirat Gill', 'Devansh Negi'],
  },
  {
    name: 'Hyderabad Hawks', short: 'HYD',
    players: ['Vamsi Reddy', 'Tarun Kondapalli', 'Rehan Siddiqui', 'Nikhil Varma', 'Charan Bandaru', 'Adil Hussain',
      'Sriram Gandham', 'Mohit Yadagiri', 'Pavan Chitti', 'Abbas Naqvi', 'Ravi Teja Boddu'],
  },
];

const PAIRS = [[0, 1], [2, 3], [1, 2], [3, 0], [0, 2], [1, 3]];

// The game number alone decides who plays, so a restarted server picks the same teams.
export function teamsForGame(game) {
  const [a, b] = PAIRS[(game - 1) % PAIRS.length];
  const swap = Math.floor((game - 1) / PAIRS.length) % 2 === 1;
  return swap ? [TEAMS[b], TEAMS[a]] : [TEAMS[a], TEAMS[b]];
}

export const bowlersOf = (team) => team.players.slice(-5);
