import bcrypt from 'bcrypt';

const COST = 10;

// Hashing is heavy on purpose. If 50 fans sign up together on a small server, 50 hashes
// at once would starve the live feed, so they wait in line and run one at a time.
let line = Promise.resolve();
function oneAtATime(work) {
  const result = line.then(work);
  line = result.catch(() => {});
  return result;
}

export const hashPassword = (password) => oneAtATime(() => bcrypt.hash(password, COST));

// With no user we still compare against a dummy hash. Otherwise a fast "wrong" would
// tell an attacker which emails have no account.
const DUMMY_HASH = bcrypt.hashSync('nobody-has-this-password', COST);
export const checkPassword = async (password, hash) => {
  const matches = await oneAtATime(() => bcrypt.compare(password, hash ?? DUMMY_HASH));
  return Boolean(hash) && matches;
};
