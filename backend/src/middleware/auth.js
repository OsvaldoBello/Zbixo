const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../utils/jwtConfig');

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido', message: 'Token não fornecido' });
  }
  const token = header.split(' ')[1];
  try {
    req.user = jwt.verify(token, getJwtSecret());
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado', message: 'Token inválido ou expirado' });
  }
};
