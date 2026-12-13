import { Router } from 'express';
import { AppError } from '../errors.js';
import { getPublicProposalByToken, submitClientResponse } from '../services/proposalService.js';

export const publicRouter = Router();

publicRouter.get('/proposals/:shareToken', async (req, res, next) => {
  try {
    const view = await getPublicProposalByToken(req.params.shareToken);
    if (!view) {
      throw new AppError(404, 'This proposal link is invalid or no longer available.');
    }
    res.json({ proposal: view });
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/proposals/:shareToken/respond', async (req, res, next) => {
  try {
    const result = await submitClientResponse(req.params.shareToken, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});
