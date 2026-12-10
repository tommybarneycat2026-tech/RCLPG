import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = Router();
router.use(authenticate);

router.get('/provinces', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT code, name FROM provinces ORDER BY name ASC',
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

router.get('/municipalities', async (req, res, next) => {
  try {
    const provinceCode = req.query.province_code;
    if (!provinceCode) {
      return res.status(400).json({ success: false, message: 'Please select a province first' });
    }
    const result = await query(
      `SELECT code, name FROM municipalities
       WHERE province_code = $1
       ORDER BY name ASC`,
      [String(provinceCode)],
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

router.get('/barangays', async (req, res, next) => {
  try {
    const municipalityCode = req.query.municipality_code;
    if (!municipalityCode) {
      return res.status(400).json({ success: false, message: 'Please select a city / municipality first' });
    }
    const result = await query(
      `SELECT code, name, sub_municipality FROM barangays
       WHERE municipality_code = $1
       ORDER BY name ASC`,
      [String(municipalityCode)],
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

export default router;
