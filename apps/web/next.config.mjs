const backend = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '');
export default {transpilePackages:['@kube/shared'],async rewrites(){return backend?[{source:'/api/kubelearn/:path*',destination:`${backend}/:path*`}]:[]}};
