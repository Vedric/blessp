import { Router } from 'express';
import { NewsletterController } from './newsletter.controller';
import { NewsletterService } from './newsletter.service';
import { NewsletterRepository } from './newsletter.repository';
import { newsletterRateLimiter } from '../../core/middleware/rate.limit';

const newsletterRepository = new NewsletterRepository();
const newsletterService = new NewsletterService(newsletterRepository);
const newsletterController = new NewsletterController(newsletterService);

const router = Router();

router.post('/subscribe', newsletterRateLimiter, newsletterController.subscribe);
router.post('/confirm', newsletterRateLimiter, newsletterController.confirm);
router.post('/unsubscribe', newsletterRateLimiter, newsletterController.unsubscribe);

export { router as newsletterRouter };
