import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

/** JWT if Authorization present; otherwise continue as anonymous.
 *  Invalid / expired / subscription-blocked tokens fail closed (do not downgrade to anonymous). */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard("jwt") {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<{ headers?: { authorization?: string } }>();
    const header = req.headers?.authorization || "";
    if (!header.toLowerCase().startsWith("bearer ")) {
      return true;
    }
    return super.canActivate(context) as boolean | Promise<boolean>;
  }

  handleRequest<TUser>(
    err: Error | null,
    user: TUser,
    _info: unknown,
    context: ExecutionContext
  ): TUser | null {
    const req = context.switchToHttp().getRequest<{ headers?: { authorization?: string } }>();
    const header = req.headers?.authorization || "";
    if (header.toLowerCase().startsWith("bearer ")) {
      if (err) throw err;
      if (!user) throw new UnauthorizedException("Invalid or inactive session");
      return user;
    }
    if (err || !user) return null;
    return user;
  }
}
