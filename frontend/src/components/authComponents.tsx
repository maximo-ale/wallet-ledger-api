import { useState } from 'react';
import type { Login, Register, UserWithTokenAndAccount } from '../api/interfaces';
import { login, register } from '../api/auth';
import { requestErrorHandler } from '../utils/requestErrorHandler';

interface RegisterProps {
    onRegisterSuccess: (token: string) => void
}

interface LoginProps {
    onLoginSuccess: (token: string) => void 
}

export const RegisterSection = ({onRegisterSuccess}: RegisterProps) => {
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [admin, setAdmin] = useState(false);

    const [error, setError] = useState("");

    const [loading, setLoading] = useState(false);

    const [result, setResult] = useState<unknown>();

    const handleRegister = async(body: Register) => {
        setLoading(true);
        let res: UserWithTokenAndAccount | null = null;
        
        try {
            setResult("Pending...");
            res = await register(body);
            onRegisterSuccess(res.token);
        } catch (err) {
            requestErrorHandler(err, setError);
        } finally {
            setLoading(false);
            setResult(res);
        }
    }

    const buttonDisabled: boolean =
        name.trim() === "" ||
        email.trim() === "" ||
        password.trim() === "";

    return (
        <section>
            <h2>Register</h2>
            <form>
                <label>Name</label>
                <input
                    type="text"
                    value={name}
                    onChange={(event) => {
                        setName(event.target.value);
                    }}
                />

                <br></br>
                <br></br>

                <label>Email</label>
                <input
                    type="email"
                    value={email}
                    onChange={(event) => {
                        setEmail(event.target.value);
                    }}
                />

                <br></br>
                <br></br>

                <label>Password</label>
                <input
                    type="text"
                    value={password}
                    onChange={(event) => {
                        setPassword(event.target.value);
                    }}
                />

                <br></br>
                <br></br>

                <label>Admin?</label>
                <input
                    type="checkbox"
                    checked={admin}
                    onChange={(event) => setAdmin(event.target.checked)}
                />
            </form>
            <button
                disabled={buttonDisabled}
                onClick={async() => await handleRegister({
                name,
                email,
                password,
                role: admin ? 'admin' : 'user'
            })}></button>

            <p>Loading: {String(loading)}</p>
            <p>Result: {JSON.stringify(result, null, 2)}</p>
            <p>Errors: {JSON.stringify(error, null, 2)}</p>
        </section>
    );
}

export const LoginSection = ({onLoginSuccess}: LoginProps) => {
    const [user, setUser] = useState("");
    const [password, setPassword] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const [result, setResult] = useState<unknown>();

    const buttonDisabled: boolean = 
        user.trim() === "" ||
        password.trim() === "";

    const handleLogin = async(body: Login) => {
        setLoading(true);
        let res: string | null = null;
        
        try {
            setResult("Pending...");
            res = await login(body);
            onLoginSuccess(res);
        } catch (err) {
            requestErrorHandler(err, setError);
        } finally {
            setLoading(false);
            setResult(res);
        }
    }
    
    return (
        <>
            <section>
            <h2>Login</h2>
            <form>
                <label>Name</label>
                <input
                    type="text"
                    value={user}
                    onChange={(event) => setUser(event.target.value)}
                />

                <br></br>
                <br></br>

                <label>Password</label>
                <input
                    type="text"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                />
            </form>
            <button
            disabled={buttonDisabled}
            onClick={async() => await handleLogin({
                nameOrEmail: user,
                password
            })}></button>

            <p>Loading: {String(loading)}</p>
            <p>Result: {JSON.stringify(result, null, 2)}</p>
            <p>Errors: {JSON.stringify(error, null, 2)}</p>
        </section>
        </>
    )
}
