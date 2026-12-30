import { Router } from 'express';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrdersRepository } from './orders.repository';
import { authenticate } from '../../core/middleware/authenticate';
import { authorizeAdmin } from '../../core/middleware/authorize';

const ordersRepository = new OrdersRepository();
const ordersService = new OrdersService(ordersRepository);
const ordersController = new OrdersController(ordersService);

const router = Router();

// Guest-checkout: no authentication required. Email is captured in the body
// so confirmations and receipts can still be sent.
router.post('/guest', ordersController.createGuest);
router.post('/guest/lookup', ordersController.lookupGuest);

router.use(authenticate);

router.post('/', ordersController.create);
router.get('/mine', ordersController.listMine);
router.get('/', authorizeAdmin, ordersController.listAll);
router.get('/:id', ordersController.getOne);
router.get('/:id/timeline', ordersController.getTimeline);
router.post('/:id/shipping-label', authorizeAdmin, ordersController.shippingLabel);
router.patch('/:id/status', authorizeAdmin, ordersController.updateStatus);

export { router as ordersRouter };
