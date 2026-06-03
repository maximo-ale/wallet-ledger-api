export const normalizeError = (
    err: unknown
): string => {    
    if (typeof err === 'object' && err !== null && 'kind' in err){
        if (err.kind === 'Validation') return 'Validation';
        if (err.kind === 'Backend') return 'Backend';
    }

    return 'Unknown error';
}
